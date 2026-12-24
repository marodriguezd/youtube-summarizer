import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from "react";
import { Check, Copy, MessageCircle, Send, TriangleAlert } from "lucide-react";

import { SUMMARY_MAX_CHARS, SUMMARY_MIN_CHARS } from "@/core/verify";
import { toWhatsAppFormat } from "@/core/whatsapp";
import { toTelegramFormat } from "@/core/telegram";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { GROUP_LABEL } from "@/components/group-label";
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

/** Primera línea del resumen sin markdown: el título del vídeo, como en el historial. */
function summaryTitle(summary: string, fallback: string): string {
  const first = summary.split("\n").find((line) => line.trim()) ?? "";
  return first.replace(/\*\*/g, "").trim() || fallback;
}

/**
 * La fila de copia de un resumen: el texto tal cual (listo para
 * Discord) y las dos conversiones de plataforma. La comparten la
 * tarjeta del resultado fresco y la del último resumen — la del
 * último la ganó en la v0.6.1, para poder recuperar el resumen
 * anterior antes de pedir uno nuevo que lo reemplace en la tarjeta
 * (el anterior se queda en el Historial, como siempre).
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
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        size="action"
        className="hover:bg-primary"
        onClick={() => onCopy(summary, "ui.copied")}
      >
        <Copy data-icon="inline-start" />
        {t("ui.copy", lang)}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="action"
        onClick={() => onCopy(toWhatsAppFormat(summary), "ui.copiedWhatsApp")}
      >
        <MessageCircle data-icon="inline-start" />
        {t("ui.copyWhatsApp", lang)}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="action"
        onClick={() => onCopy(toTelegramFormat(summary), "ui.copiedTelegram")}
      >
        <Send data-icon="inline-start" />
        {t("ui.copyTelegram", lang)}
      </Button>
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
    try {
      const http = await createHttp();
      // Cada sub-paso anuncia su etiqueta propia: la vista dice qué
      // proveedor está corriendo de verdad en cada momento.
      const STAGE_KEYS: Record<SummarizeStage, string> = {
        "transcript-notegpt": "ui.stageNoteGpt",
        "transcript-captions": "ui.stageCaptions",
        summary: "ui.stageSummary",
      };
      const stageText = (stage: SummarizeStage): void =>
        onStatus(t(STAGE_KEYS[stage], lang));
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
  // (aria-describedby → el Alert, WCAG 3.3.1): es el que el usuario
  // corrige editando este input. Los errores de sistema (credenciales,
  // transcripción, Gemini) no son de este campo: viven solo en el
  // Alert genérico y el input no los referencia.
  const urlInvalid = errorKind === "invalid-url";

  return (
    <>
      <Card>
        <CardContent>
          <form onSubmit={onSubmit} className="flex flex-col gap-3">
            <FieldGroup className="gap-3">
              <Field
                className="gap-3"
                data-invalid={urlInvalid || undefined}
              >
                <FieldLabel htmlFor="url" className={GROUP_LABEL}>
                  {t("ui.urlLabel", lang)}
                </FieldLabel>
                <div className="flex items-center gap-2">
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
                    size="field"
                    className="flex-1"
                  />
                  <Button
                    type="submit"
                    size="action"
                    disabled={working}
                    className="hover:bg-primary disabled:pointer-events-auto disabled:opacity-60"
                  >
                    {t("ui.summarize", lang)}
                  </Button>
                </div>
              </Field>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>

      {working && longRun && (
        <p className="m-0 text-sm text-muted-foreground">
          {t("ui.longSummaryNote", lang)}
        </p>
      )}
      {error !== "" && (
        <Alert variant="destructive" id="summarize-error">
          <AlertDescription className="whitespace-pre-wrap">
            {error}
          </AlertDescription>
        </Alert>
      )}

      {result && (
        <Card>
          <CardHeader>
            <div className="flex items-start gap-3">
              {thumbVisible && (
                <img
                  src={`https://i.ytimg.com/vi/${result.videoId}/hqdefault.jpg`}
                  alt=""
                  className="w-32 shrink-0 rounded-lg"
                  onError={() => setThumbVisible(false)}
                />
              )}
              <div className="flex min-w-0 flex-col items-start gap-1.5">
                <CardTitle asChild>
                  <h2>{t("ui.resultTitle", lang)}</h2>
                </CardTitle>
                <p className="m-0 font-semibold">
                  {summaryTitle(result.summary, result.videoUrl)}
                </p>
                <Badge
                  variant={result.inBand ? "default" : "warning"}
                  title={t("ui.charCountTitle", lang)}
                >
                  {result.inBand ? <Check /> : <TriangleAlert />}
                  {t("ui.charCount", lang, {
                    count: result.charCount,
                    min: SUMMARY_MIN_CHARS,
                    max: SUMMARY_MAX_CHARS,
                  })}
                </Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <SummaryText ref={resultPre} className="max-h-[50vh]">
              {result.summary}
            </SummaryText>
            <CopyActions
              summary={result.summary}
              lang={lang}
              onCopy={onCopy}
            />
          </CardContent>
        </Card>
      )}

      {!result && latest && (
        <Card>
          <CardHeader className="gap-2">
            <CardTitle asChild className={GROUP_LABEL}>
              <h2>{t("ui.resultTitle", lang)}</h2>
            </CardTitle>
            <CardAction>
              <span className="text-sm text-muted-foreground">
                {new Date(latest.createdAt).toLocaleString(lang)}
              </span>
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="m-0 font-semibold">
              {summaryTitle(latest.summary, latest.url)}
            </p>
            <SummaryText ref={latestPre} className="max-h-40">
              {latest.summary}
            </SummaryText>
            <CopyActions
              summary={latest.summary}
              lang={lang}
              onCopy={(text, statusKey) => onCopy(text, statusKey, latestPre)}
            />
          </CardContent>
        </Card>
      )}
    </>
  );
}
