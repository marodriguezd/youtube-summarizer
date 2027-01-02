import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from "react";
import {
  Check,
  Copy,
  Link2,
  MessageCircle,
  Send,
  TriangleAlert,
} from "lucide-react";

import { SUMMARY_MAX_CHARS, SUMMARY_MIN_CHARS, pyLen } from "@/core/verify";
import { toWhatsAppFormat } from "@/core/whatsapp";
import { toTelegramFormat } from "@/core/telegram";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { HAIRLINE, HAIRLINE_CTA } from "@/components/ui/lame";
import { Squircle } from "@/components/ui/squircle";
import { ExpressiveLoader } from "@/components/expressive-loader";
import { SummaryText } from "@/components/summary-text";
import {
  SummarizeError,
  summarizeVideo,
  type SummarizeErrorKind,
  type SummarizeResult,
  type SummarizeStage,
} from "@/ui/controller";
import type { HttpClient } from "@/core/http";
import { newHistoryId, type HistoryEntry } from "@/ui/history";
import { t } from "@/ui/i18n";
import type { AppSettings } from "@/ui/settings";

export interface SummarizeViewDeps {
  getSettings(): AppSettings;
  createHttp(): Promise<HttpClient>;
  /** Pliega el formulario de ajustes y lo persiste: lo que main.ts hacía al arrancar un resumen. */
  onBeforeRun(): void;
  onSaved(entry: HistoryEntry): void;
  onHaptic(): void;
  /** Escribe en la línea de estado de la app (la región role="status" vive fuera de las vistas). */
  onStatus(text: string): void;
  /** Avisa de si hay un resumen en curso: la línea de estado pinta el loader junto al texto. */
  onWorkingChange(working: boolean): void;
}

// La vista viste la gramática del rediseño Wonder (ficha del 2 ene
// 2027, la de Zen): cabecera de vista con kicker + titular Syne,
// tarjetas que dibuja el motor Lamé (Squircle) — el formulario en la
// elevada, el resto en el monolito —, el campo rehundido en el well,
// los estados (trabajando / error) resueltos DENTRO de las tarjetas
// y los chips de banda y de etapa como z-chip. Las hairlines que el
// motor no exporta como constante (foco, error, menta, ámbar) se
// componen aquí con color-mix sobre el token de la familia, con las
// alphas de la preview aprobada (parada superior más marcada).

/** Kicker de la ficha: 9,5 px, tracking .11em, en el primario. */
const KICKER =
  "text-[9.5px] font-bold tracking-[0.11em] text-primary uppercase";

type Hairline = readonly [string, string, string];

const mix = (token: string, alpha: number): string =>
  `color-mix(in srgb, var(${token}) ${alpha}%, transparent)`;

const HAIRLINE_FOCUS: Hairline = [
  mix("--primary", 55),
  mix("--primary", 28),
  mix("--primary", 28),
];
const HAIRLINE_ERROR: Hairline = [
  mix("--destructive", 55),
  mix("--destructive", 26),
  mix("--destructive", 26),
];
const HAIRLINE_ERROR_SOFT: Hairline = [
  mix("--destructive", 32),
  mix("--destructive", 13),
  mix("--destructive", 13),
];
const HAIRLINE_MINT: Hairline = [
  mix("--on-mint-container", 36),
  mix("--on-mint-container", 14),
  mix("--on-mint-container", 14),
];
const HAIRLINE_AMBER: Hairline = [
  mix("--tertiary", 36),
  mix("--tertiary", 14),
  mix("--tertiary", 14),
];

/** Etiqueta larga de cada etapa: la que anuncia la línea de estado. */
const STAGE_KEYS: Record<SummarizeStage, string> = {
  "transcript-notegpt": "ui.stageNoteGpt",
  "transcript-captions": "ui.stageCaptions",
  summary: "ui.stageSummary",
};

/** Palabra de estado en Syne de la tarjeta «trabajando». */
const WORKING_KEYS: Record<SummarizeStage, string> = {
  "transcript-notegpt": "ui.workingNoteGpt",
  "transcript-captions": "ui.workingCaptions",
  summary: "ui.workingSummary",
};

/** Etiqueta corta de cada etapa en el chip del stepper. */
const STEP_KEYS: Record<SummarizeStage, string> = {
  "transcript-notegpt": "ui.stepNoteGpt",
  "transcript-captions": "ui.stepCaptions",
  summary: "ui.stepSummary",
};

/** Primera línea del resumen sin markdown: el título del vídeo, como en el historial. */
function summaryTitle(summary: string, fallback: string): string {
  const first = summary.split("\n").find((line) => line.trim()) ?? "";
  return first.replace(/\*\*/g, "").trim() || fallback;
}

/**
 * El chip de banda (z-chip de la ficha: glifo + cifra tabular,
 * nunca solo color): menta con check dentro de la banda, ámbar con
 * aviso fuera. Lo comparten la tarjeta del resultado y la del
 * último resumen — la del último calcula su conteo del propio texto
 * guardado (pyLen, el mismo conteo del controlador).
 */
function BandChip({
  count,
  inBand,
  lang,
}: {
  count: number;
  inBand: boolean;
  lang: string;
}) {
  return (
    <Squircle
      as="span"
      radius={10}
      exponent={3.6}
      fill={inBand ? "var(--mint-container)" : "var(--tertiary-container)"}
      stroke={inBand ? HAIRLINE_MINT : HAIRLINE_AMBER}
      title={t("ui.charCountTitle", lang)}
      className={`inline-flex items-center gap-[5px] px-2.5 py-[5px] text-[10.5px] font-semibold whitespace-nowrap ${
        inBand
          ? "text-[var(--on-mint-container)]"
          : "text-[var(--on-tertiary-container)]"
      }`}
    >
      {inBand ? (
        <Check size={11} aria-hidden="true" />
      ) : (
        <TriangleAlert size={11} aria-hidden="true" />
      )}
      <span className="tabular-nums">
        {t("ui.charCount", lang, {
          count,
          min: SUMMARY_MIN_CHARS,
          max: SUMMARY_MAX_CHARS,
        })}
      </span>
    </Squircle>
  );
}

/**
 * La fila de copia de un resumen: el texto tal cual (listo para
 * Discord) y las dos conversiones de plataforma. La comparten la
 * tarjeta del resultado fresco y la del último resumen — la del
 * último la ganó en la v0.6.1, para poder recuperar el resumen
 * anterior antes de pedir uno nuevo que lo reemplace en la tarjeta
 * (el anterior se queda en el Historial, como siempre). En la
 * gramática nueva son z-btn: la copia de Discord es la acción que
 * produce y va en el CTA de la familia; WhatsApp y Telegram, en la
 * elevada-2 (var(--muted)).
 */
function CopyActions({
  summary,
  lang,
  onCopy,
}: {
  summary: string;
  lang: string;
  onCopy: (text: string, statusKey: string) => void;
}) {
  const btn =
    "inline-flex min-h-[33px] cursor-pointer items-center justify-center gap-1.5 px-[11px] py-1.5 text-[11px] font-semibold outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:[outline-color:var(--ring)]";
  return (
    <div className="flex flex-wrap gap-[7px]">
      <Squircle
        as="button"
        type="button"
        radius={12}
        exponent={3.7}
        fill="var(--cta)"
        stroke={HAIRLINE_CTA}
        className={`${btn} text-[var(--cta-foreground)]`}
        onClick={() => onCopy(summary, "ui.copied")}
      >
        <Copy size={13} aria-hidden="true" />
        {t("ui.copy", lang)}
      </Squircle>
      <Squircle
        as="button"
        type="button"
        radius={12}
        exponent={3.7}
        fill="var(--muted)"
        stroke={HAIRLINE}
        className={`${btn} text-[var(--subtle-foreground)]`}
        onClick={() => onCopy(toWhatsAppFormat(summary), "ui.copiedWhatsApp")}
      >
        <MessageCircle size={13} aria-hidden="true" />
        {t("ui.copyWhatsApp", lang)}
      </Squircle>
      <Squircle
        as="button"
        type="button"
        radius={12}
        exponent={3.7}
        fill="var(--muted)"
        stroke={HAIRLINE}
        className={`${btn} text-[var(--subtle-foreground)]`}
        onClick={() => onCopy(toTelegramFormat(summary), "ui.copiedTelegram")}
      >
        <Send size={13} aria-hidden="true" />
        {t("ui.copyTelegram", lang)}
      </Squircle>
    </div>
  );
}

export function SummarizeView({
  lang,
  latest,
  getSettings,
  createHttp,
  onBeforeRun,
  onSaved,
  onHaptic,
  onStatus,
  onWorkingChange,
}: {
  lang: string;
  latest: HistoryEntry | null;
} & SummarizeViewDeps) {
  const [url, setUrl] = useState("");
  const [working, setWorking] = useState(false);
  const [longRun, setLongRun] = useState(false);
  const [error, setError] = useState("");
  const [errorKind, setErrorKind] = useState<SummarizeErrorKind | null>(null);
  const [result, setResult] = useState<SummarizeResult | null>(null);
  const [thumbVisible, setThumbVisible] = useState(true);
  const [urlFocused, setUrlFocused] = useState(false);
  // La tarjeta «trabajando» enseña la etapa en curso y el pipeline
  // del run: son presentación de lo que el controlador anuncia por
  // onStage, sin tocar su lógica.
  const [stage, setStage] = useState<SummarizeStage | null>(null);
  const [steps, setSteps] = useState<SummarizeStage[]>([]);
  const resultPre = useRef<HTMLPreElement>(null);
  const latestPre = useRef<HTMLPreElement>(null);

  // La línea de estado vive a nivel de app (components/status-line):
  // esta vista solo le empuja su texto y su estado de trabajo.
  useEffect(() => {
    onWorkingChange(working);
  }, [working, onWorkingChange]);

  const copyText = async (
    text: string,
    statusKey: string,
    pre: RefObject<HTMLPreElement | null> = resultPre,
  ): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      onStatus(t(statusKey, lang));
    } catch {
      // WebViews without clipboard permission: fall back to manual selection.
      const range = document.createRange();
      if (pre.current) range.selectNodeContents(pre.current);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      onStatus(t("ui.copyFallback", lang));
    }
  };

  const run = async (): Promise<void> => {
    setError("");
    setErrorKind(null);
    setResult(null);
    setLongRun(false);
    setWorking(true);
    // Los ajustes pueden haberse editado sin «Guardar ajustes»:
    // main.ts los pliega y persiste antes de leerlos aquí.
    onBeforeRun();
    const settings = getSettings();
    // El pipeline que el stepper enseña es el que el controlador va
    // a recorrer: NoteGPT solo entra si hay credenciales (la misma
    // condición con la que ui/controller compone su cadena).
    setSteps(
      settings.ngEmail.trim() && settings.ngPassword
        ? ["transcript-notegpt", "transcript-captions", "summary"]
        : ["transcript-captions", "summary"],
    );
    setStage(null);
    try {
      const http = await createHttp();
      // Cada sub-paso anuncia su etiqueta propia: la vista dice qué
      // proveedor está corriendo de verdad en cada momento — en la
      // línea de estado de la app y en la tarjeta «trabajando».
      const stageText = (next: SummarizeStage): void => {
        onStatus(t(STAGE_KEYS[next], lang));
        setStage(next);
      };
      const value = await summarizeVideo(
        {
          http,
          settings,
          onStage: stageText,
          onLongTranscript: () => setLongRun(true),
        },
        url,
      );
      setResult(value);
      setThumbVisible(true);
      onStatus(t(value.inBand ? "ui.readyInBand" : "ui.readyOutBand", lang));
      onSaved({
        id: newHistoryId(value.videoId),
        url: value.videoUrl,
        videoId: value.videoId,
        createdAt: new Date().toISOString(),
        summary: value.summary,
      });
    } catch (e) {
      onStatus("");
      setErrorKind(e instanceof SummarizeError ? e.kind : null);
      setError(
        e instanceof SummarizeError
          ? e.message
          : t("ui.unexpectedError", lang, {
              message: e instanceof Error ? e.message : String(e),
            }),
      );
    } finally {
      setWorking(false);
    }
  };

  const onSubmit = (event: FormEvent): void => {
    event.preventDefault();
    onHaptic();
    void run();
  };

  const onCopy = (
    text: string,
    statusKey: string,
    pre?: RefObject<HTMLPreElement | null>,
  ): void => {
    onHaptic();
    void copyText(text, statusKey, pre);
  };

  // Solo el error de URL/vídeo marca el campo y se vincula a él
  // (aria-describedby → la tarjeta de error, WCAG 3.3.1): es el que
  // el usuario corrige editando este input. Los errores de sistema
  // (credenciales, transcripción, Gemini) no son de este campo:
  // viven en la misma tarjeta tonal coral, pero el input no los
  // referencia ni se tiñe por ellos.
  const urlInvalid = errorKind === "invalid-url";

  // El trazo del pozo sigue a la familia del momento: error si el
  // campo es el marcado, primario con el foco dentro o con la
  // tarjeta «trabajando» visible (la preview pinta la pantalla de
  // trabajo con el pozo en la familia primaria, aunque el foco ya
  // haya pasado al botón), hairline neutra en reposo.
  const wellStroke = urlInvalid
    ? HAIRLINE_ERROR
    : urlFocused || working
      ? HAIRLINE_FOCUS
      : HAIRLINE;

  // La etapa que enseña la tarjeta «trabajando»: la última anunciada
  // o, antes de la primera (mientras se crea el transporte), la
  // primera del pipeline. El % es la fracción de etapas completadas
  // — el controlador no expone un progreso más fino y la vista no
  // inventa otro.
  const activeStage: SummarizeStage = stage ?? steps[0] ?? "summary";
  const stageIndex = Math.max(0, steps.indexOf(activeStage));
  const percent =
    steps.length > 0 ? Math.round((stageIndex / steps.length) * 100) : 0;

  // El conteo del último resumen sale de su propio texto guardado.
  const latestCount = latest ? pyLen(latest.summary) : 0;
  const latestInBand =
    SUMMARY_MIN_CHARS <= latestCount && latestCount <= SUMMARY_MAX_CHARS;

  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-0.5">
        <div>
          {/* El kicker es la etiqueta de navegación sin su emoji
              heredado, como hace ui/main.ts con las suyas: los
              componentes nuevos ponen el texto, no el glifo. */}
          <p className={`m-0 ${KICKER}`}>
            {t("ui.navSummarize", lang).replace(/^[^\p{L}]+/u, "")}
          </p>
          <h2 className="font-display mt-[3px] text-[20px] leading-tight font-bold md:text-[21px]">
            {t("ui.viewSummarizeTitle", lang)}
          </h2>
        </div>
        {/* La nota de la cabecera solo vive en md+: los marcos
            móviles de la preview enseñan solo kicker + titular. */}
        <span className="hidden text-xs text-muted-foreground md:block">
          {t("ui.viewSummarizeNote", lang)}
        </span>
      </div>

      <Squircle
        radius={18}
        exponent={3.8}
        fill="var(--popover)"
        stroke={HAIRLINE}
        className="p-[15px]"
      >
        <form onSubmit={onSubmit} className="flex flex-col">
          <FieldGroup className="gap-0">
            <Field className="gap-0" data-invalid={urlInvalid || undefined}>
              <FieldLabel htmlFor="url" className={KICKER}>
                {t("ui.urlLabel", lang)}
              </FieldLabel>
              {/* Marco 12 de la preview: en móvil el campo ocupa
                  todo el ancho y el botón baja debajo a ancho
                  completo; desde md, la fila actual (campo + botón
                  al lado, estirados a la misma altura). */}
              <div className="mt-[9px] flex flex-col items-stretch gap-[9px] md:flex-row">
                <Squircle
                  radius={14}
                  exponent={3.7}
                  fill="var(--well)"
                  stroke={wellStroke}
                  className="flex min-w-0 flex-1 items-center gap-2 px-3"
                >
                  <Link2
                    size={15}
                    aria-hidden="true"
                    className="shrink-0 text-muted-foreground"
                  />
                  <Input
                    id="url"
                    type="text"
                    inputMode="url"
                    placeholder="https://www.youtube.com/watch?v=…"
                    required
                    aria-invalid={urlInvalid || undefined}
                    aria-describedby={urlInvalid ? "summarize-error" : undefined}
                    value={url}
                    onChange={(event) => setUrl(event.target.value)}
                    onFocus={() => setUrlFocused(true)}
                    onBlur={() => setUrlFocused(false)}
                    className="mt-0 h-auto min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 py-[0.55rem] shadow-none outline-none placeholder:text-muted-foreground focus-visible:border-transparent focus-visible:ring-0 aria-invalid:border-transparent aria-invalid:ring-0"
                  />
                </Squircle>
                <Squircle
                  as="button"
                  type="submit"
                  radius={13}
                  exponent={3.7}
                  fill="var(--cta)"
                  stroke={HAIRLINE_CTA}
                  disabled={working}
                  className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center px-5 text-[13px] font-semibold text-[var(--cta-foreground)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:[outline-color:var(--ring)] disabled:opacity-55 md:w-auto"
                >
                  {t("ui.summarize", lang)}
                </Squircle>
              </div>
            </Field>
          </FieldGroup>

          {error !== "" && (
            <Squircle
              id="summarize-error"
              role="alert"
              radius={14}
              exponent={3.7}
              fill="var(--error-container)"
              stroke={HAIRLINE_ERROR_SOFT}
              className="mt-[11px] flex items-start gap-[10px] px-[13px] py-[11px]"
            >
              <TriangleAlert
                size={16}
                aria-hidden="true"
                className="mt-[1px] shrink-0 text-[var(--destructive)]"
              />
              <span className="text-[12.5px] leading-[1.55] whitespace-pre-wrap text-[var(--on-error-container)]">
                {error}
              </span>
            </Squircle>
          )}
        </form>
      </Squircle>

      {working && (
        <Squircle
          radius={18}
          exponent={3.8}
          fill="var(--card)"
          stroke={HAIRLINE}
          className="p-4"
        >
          <div className="flex items-center gap-[13px]">
            <ExpressiveLoader />
            <div className="min-w-0">
              <p className="font-display m-0 text-[17px] leading-tight font-bold">
                {t(WORKING_KEYS[activeStage], lang)}
              </p>
              <p className="m-0 mt-[2px] text-[13px] text-muted-foreground">
                {t(STAGE_KEYS[activeStage], lang)}
              </p>
            </div>
            <Squircle
              as="span"
              radius={10}
              exponent={3.6}
              fill="var(--muted)"
              stroke={HAIRLINE}
              className="ml-auto inline-flex items-center px-2.5 py-[5px] text-[10.5px] font-semibold whitespace-nowrap text-[var(--subtle-foreground)]"
            >
              <span className="tabular-nums">{percent} %</span>
            </Squircle>
          </div>
          <div className="mt-[14px] flex flex-wrap gap-1.5">
            {steps.map((step, i) => {
              const state =
                i < stageIndex ? "done" : i === stageIndex ? "current" : "todo";
              return (
                <Squircle
                  key={step}
                  as="span"
                  radius={11}
                  exponent={3.6}
                  fill={
                    state === "done"
                      ? "var(--mint-container)"
                      : state === "current"
                        ? "var(--cta)"
                        : "var(--muted)"
                  }
                  stroke={
                    state === "done"
                      ? HAIRLINE_MINT
                      : state === "current"
                        ? HAIRLINE_CTA
                        : HAIRLINE
                  }
                  className={`inline-flex items-center gap-[5px] px-2.5 py-[5px] text-[10.5px] font-semibold whitespace-nowrap ${
                    state === "done"
                      ? "text-[var(--on-mint-container)]"
                      : state === "current"
                        ? "text-[var(--cta-foreground)]"
                        : "text-muted-foreground"
                  }`}
                >
                  {state === "done" ? (
                    <Check size={11} aria-hidden="true" />
                  ) : (
                    <span className="font-bold tabular-nums">{i + 1}</span>
                  )}
                  {t(STEP_KEYS[step], lang)}
                </Squircle>
              );
            })}
          </div>
          <div className="mt-[14px] h-[7px] overflow-hidden rounded-full bg-[var(--well)] shadow-[inset_0_0_0_1px_var(--hairline-mid)]">
            <div
              className="h-full rounded-full transition-[width] duration-500"
              style={{
                width: `${percent}%`,
                background:
                  "linear-gradient(90deg, var(--primary), var(--on-mint-container))",
              }}
            />
          </div>
        </Squircle>
      )}
      {working && longRun && (
        <p className="m-0 text-[13px] leading-[1.55] text-muted-foreground">
          {t("ui.longSummaryNote", lang)}
        </p>
      )}

      {result && (
        <Squircle
          radius={18}
          exponent={3.8}
          fill="var(--popover)"
          stroke={HAIRLINE}
          className="p-[15px]"
        >
          <div className="flex items-start gap-[13px]">
            {thumbVisible && (
              // La miniatura es medio, no croma (ficha): esquinas
              // de medio (rounded 13) y la insignia de play de la
              // preview encima — pastilla oscura abajo a la
              // izquierda con el triángulo blanco. En móvil no se
              // pinta (marco 12: la tarjeta va apilada, sin
              // miniatura); el chip de duración de la preview no
              // se implementa: la app no guarda la duración.
              <span className="relative hidden w-[168px] max-w-[45%] shrink-0 overflow-hidden rounded-[13px] md:block">
                <img
                  src={`https://i.ytimg.com/vi/${result.videoId}/hqdefault.jpg`}
                  alt=""
                  className="aspect-video w-full object-cover"
                  onError={() => setThumbVisible(false)}
                />
                <span
                  aria-hidden="true"
                  className="absolute bottom-[9px] left-[9px] grid size-[30px] place-items-center rounded-[10px] bg-[rgba(11,14,19,0.72)]"
                >
                  <svg
                    viewBox="0 0 24 24"
                    width={13}
                    height={13}
                    className="block"
                  >
                    <path d="M8 7.4v9.2L15.6 12z" fill="#EDF2E9" />
                  </svg>
                </span>
              </span>
            )}
            <div className="min-w-0">
              <p className={`m-0 ${KICKER}`}>{t("ui.resultTitle", lang)}</p>
              <h2 className="mt-[5px] text-[15px] leading-snug font-bold">
                {summaryTitle(result.summary, result.videoUrl)}
              </h2>
              <div className="mt-2">
                <BandChip
                  count={result.charCount}
                  inBand={result.inBand}
                  lang={lang}
                />
              </div>
            </div>
          </div>
          <SummaryText ref={resultPre} className="mt-[13px] max-h-[50vh]">
            {result.summary}
          </SummaryText>
          <div className="mt-3">
            <CopyActions summary={result.summary} lang={lang} onCopy={onCopy} />
          </div>
        </Squircle>
      )}

      {!result && latest && (
        <Squircle
          radius={18}
          exponent={3.8}
          fill="var(--card)"
          stroke={HAIRLINE}
          className="p-[15px]"
        >
          <div className="flex items-baseline justify-between gap-[10px]">
            <p className={`m-0 ${KICKER}`}>{t("ui.latestTitle", lang)}</p>
            <span className="text-xs text-muted-foreground tabular-nums">
              {new Date(latest.createdAt).toLocaleString(lang)}
            </span>
          </div>
          <h2 className="mt-[9px] text-[15px] leading-snug font-bold">
            {summaryTitle(latest.summary, latest.url)}
          </h2>
          <div className="mt-[9px]">
            <BandChip count={latestCount} inBand={latestInBand} lang={lang} />
          </div>
          <SummaryText ref={latestPre} className="mt-[13px] max-h-40">
            {latest.summary}
          </SummaryText>
          <div className="mt-3">
            <CopyActions
              summary={latest.summary}
              lang={lang}
              onCopy={(text, statusKey) => onCopy(text, statusKey, latestPre)}
            />
          </div>
        </Squircle>
      )}
    </>
  );
}
