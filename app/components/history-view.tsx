import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Copy,
  History,
  MessageCircle,
  Send,
  Trash2,
} from "lucide-react";

import { pyLen } from "@/core/verify";
import { toWhatsAppFormat } from "@/core/whatsapp";
import { toTelegramFormat } from "@/core/telegram";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  HAIRLINE,
  HAIRLINE_CTA,
  HAIRLINE_ERROR,
  HAIRLINE_MINT,
  lamePath,
} from "@/components/ui/lame";
import { GlassSquircle, Squircle } from "@/components/ui/squircle";
import { SummaryText } from "@/components/summary-text";
import type { HistoryEntry } from "@/ui/history";
import { t } from "@/ui/i18n";

// Vista Historial en la gramática del rediseño Wonder (ficha del
// 2 ene 2027): cabecera de vista con kicker + titular Syne y chip
// contador, filas monolito en el escalón elevada-2 con la miniatura
// recortada por el motor Lamé, detalle con acciones z-btn y la hoja
// «Vaciar historial» como asiento de cristal modal. La lógica no
// cambia: mismo store, mismas copias formateadas, mismo respaldo de
// copiado por selección.

export interface HistoryViewDeps {
  onRemove(id: string): void;
  onClear(): void;
  /** El feedback de copiado vive en la línea de estado de Resumir, como en la interfaz vanilla. */
  notifyStatus(text: string): void;
  onHaptic(): void;
  /** CTA del vacío («Resumir mi primer vídeo»): navega a Resumir; si la dep no llega, el botón no se pinta. */
  onEmptyCta?: () => void;
}

/** Primera línea del resumen sin markdown: el título de la entrada, como en el historial vanilla. */
function entryTitle(entry: HistoryEntry): string {
  const first = entry.summary.split("\n").find((line) => line.trim()) ?? "";
  return first.replace(/\*\*/g, "").trim() || entry.url;
}

/** La etiqueta de navegación sin el emoji heredado: el kicker de la vista. */
function navLabel(lang: string): string {
  return t("ui.navHistory", lang).replace(/^[^\p{L}]+/u, "");
}

type ZTone = "ghost" | "muted" | "soft" | "cta" | "coral";

/**
 * El botón z-btn de la gramática: silueta Lamé r12·n3.7 dibujada por
 * el motor (el z-btn sm de la preview), hairline en degradado y los
 * tonos de la ficha — fantasma (sin relleno), monolito elevada-2
 * (texto pleno o atenuado «soft», el de las conversiones), CTA
 * afirmativo profundo y coral tonal destructivo. El contenido va en
 * un único span que el propio Squircle eleva sobre la silueta (su
 * selector de hijos no alcanza a los <svg> sueltos).
 */
function ZButton({
  tone = "muted",
  onClick,
  children,
}: {
  tone?: ZTone;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <Squircle
      as="button"
      type="button"
      radius={12}
      exponent={3.7}
      fill={
        tone === "ghost"
          ? "none"
          : tone === "coral"
            ? "var(--error-container)"
            : tone === "cta"
              ? "var(--cta)"
              : "var(--muted)"
      }
      stroke={
        tone === "coral"
          ? HAIRLINE_ERROR
          : tone === "cta"
            ? HAIRLINE_CTA
            : HAIRLINE
      }
      onClick={onClick}
      className={`inline-flex items-center justify-center px-[13px] py-[7px] text-xs font-semibold ${
        tone === "coral"
          ? "text-on-error-container"
          : tone === "cta"
            ? "text-cta-foreground"
            : tone === "ghost" || tone === "soft"
              ? "text-subtle-foreground"
              : "text-foreground"
      }`}
    >
      <span className="inline-flex items-center gap-1.5">{children}</span>
    </Squircle>
  );
}

/** Cabecera de vista: kicker en el primario + titular Syne + chip
    contador menta; con la lista vacía, la preview sustituye el chip
    por la nota «En este dispositivo». En móvil (marco 13) el chip
    se compacta a la cifra sola y la nota no se pinta. */
function ViewHead({
  lang,
  count,
}: {
  lang: string;
  count: number;
}) {
  return (
    <div className="flex items-end justify-between gap-2">
      <div>
        <div className="text-[9.5px] font-bold tracking-[0.11em] text-primary uppercase">
          {navLabel(lang)}
        </div>
        <h2 className="font-display mt-[3px] text-[20px] leading-tight font-bold md:text-[21px]">
          {t("ui.historyTitle", lang)}
        </h2>
      </div>
      {count === 0 ? (
        // La nota de dispositivo es eso, una nota: bajo md los
        // marcos móviles enseñan solo kicker + titular.
        <span className="hidden shrink-0 text-xs text-muted-foreground md:block">
          {t("ui.historyOnDevice", lang)}
        </span>
      ) : (
        <Squircle
          as="span"
          radius={10}
          exponent={3.6}
          fill="var(--mint-container)"
          stroke={HAIRLINE_MINT}
          className="inline-flex shrink-0 items-center px-2.5 py-1 text-[11px] font-semibold text-on-mint-container"
        >
          {/* Marco 13: en móvil el chip enseña solo la cifra; el
              texto completo («{count} guardados») vive desde md. */}
          <span className="tabular-nums md:hidden">{count}</span>
          <span className="hidden tabular-nums md:inline">
            {t("ui.historyCount", lang, { count })}
          </span>
        </Squircle>
      )}
    </div>
  );
}

function HistoryItem({
  entry,
  lang,
  onOpen,
}: {
  entry: HistoryEntry;
  lang: string;
  onOpen: () => void;
}) {
  const [thumbVisible, setThumbVisible] = useState(true);
  const [hover, setHover] = useState(false);
  return (
    <li style={{ filter: "drop-shadow(var(--row-shadow))" }}>
      {/* La entrada es UN control (abre el detalle) y su superficie la
          dibuja el motor: fila monolito (--card), r16·n3.8 con
          hairline neutra, y la miniatura recortada con el camino
          Lamé de su caja fija (86×54, r10), con la insignia de play
          de la preview dentro en md+. El chip de caracteres
          sube al escalón elevada-2 (--muted), como manda la
          jerarquía tonal de la ficha. Al pasar el ratón o el foco,
          la fila sube ese mismo escalón (el patrón de estado del
          rail), y su sombra card-l — solo en claro — la pone el
          envoltorio con el token --row-shadow, sin tocar el prop de
          sombra del motor, que es ciego al esquema. */}
      <Squircle
        as="button"
        type="button"
        radius={16}
        exponent={3.8}
        fill={hover ? "var(--muted)" : "var(--card)"}
        stroke={HAIRLINE}
        onClick={onOpen}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={() => setHover(true)}
        onBlur={() => setHover(false)}
        className="flex w-full items-center gap-3 px-[13px] py-[11px] text-left"
      >
        {thumbVisible && (
          // El recorte Lamé pasa al envoltorio para que la
          // insignia de play quede dentro de la silueta, como el
          // overflow:hidden del medio en la preview. La insignia
          // (pastilla oscura con el triángulo blanco, abajo a la
          // izquierda) solo vive en md+: el marco móvil 13 no la
          // dibuja. El chip de duración tampoco: sin dato.
          <span
            className="relative block h-[54px] w-[86px] shrink-0"
            style={{
              clipPath: `path('${lamePath(86, 54, 10, 3.6)}')`,
            }}
          >
            <img
              src={`https://i.ytimg.com/vi/${entry.videoId}/hqdefault.jpg`}
              alt=""
              className="block h-full w-full object-cover"
              onError={() => setThumbVisible(false)}
            />
            <span
              aria-hidden="true"
              className="absolute bottom-[7px] left-[7px] hidden size-5 place-items-center rounded-[6px] bg-[rgba(11,14,19,0.72)] md:grid"
            >
              <svg viewBox="0 0 24 24" width={9} height={9} className="block">
                <path d="M8 7.4v9.2L15.6 12z" fill="#EDF2E9" />
              </svg>
            </span>
          </span>
        )}
        <span className="flex min-w-0 flex-col items-start gap-1">
          <span className="text-[12.5px] font-semibold">
            {entryTitle(entry)}
          </span>
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">
              {new Date(entry.createdAt).toLocaleString(lang)}
            </span>
            <Squircle
              as="span"
              radius={8}
              exponent={3.5}
              fill="var(--muted)"
              title={t("ui.charCountTitle", lang)}
              className="inline-flex px-2 py-[3px] text-[11px] text-subtle-foreground"
            >
              <span className="tabular-nums">{pyLen(entry.summary)}</span>
            </Squircle>
          </span>
        </span>
        <ChevronRight
          className="relative ml-auto size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
      </Squircle>
    </li>
  );
}

export function HistoryView({
  lang,
  entries,
  onRemove,
  onClear,
  notifyStatus,
  onHaptic,
  onEmptyCta,
}: {
  lang: string;
  entries: HistoryEntry[];
} & HistoryViewDeps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const detailPre = useRef<HTMLPreElement>(null);
  const open = entries.find((e) => e.id === openId);

  // Regla de cesión del cristal (ficha): con la hoja modal abierta,
  // la cabecera cede su cristal y pasa a monolito — la hoja lo
  // declara en <body data-sheet-open="true"> y la CSS de tailwind
  // hace el resto. Al cerrar o desmontar, el atributo se retira.
  useEffect(() => {
    return () => {
      delete document.body.dataset.sheetOpen;
    };
  }, []);
  const handleClearOpenChange = (next: boolean): void => {
    setClearOpen(next);
    if (next) {
      document.body.dataset.sheetOpen = "true";
    } else {
      delete document.body.dataset.sheetOpen;
    }
  };

  const copyText = async (text: string, statusKey: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      notifyStatus(t(statusKey, lang));
    } catch {
      // WebViews without clipboard permission: fall back to manual selection.
      const range = document.createRange();
      if (detailPre.current) range.selectNodeContents(detailPre.current);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      notifyStatus(t("ui.copyFallback", lang));
    }
  };

  if (open) {
    return (
      <div className="flex flex-col gap-3">
        <div>
          <div className="text-[9.5px] font-bold tracking-[0.11em] text-primary uppercase">
            {navLabel(lang)}
          </div>
          <h2 className="font-display mt-[3px] text-[19px] leading-snug font-bold">
            {entryTitle(open)}
          </h2>
        </div>
        <p className="m-0 text-xs text-muted-foreground">
          {new Date(open.createdAt).toLocaleString(lang)} · {open.url}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <ZButton
            tone="ghost"
            onClick={() => {
              onHaptic();
              setOpenId(null);
            }}
          >
            <ArrowLeft className="size-[13px] shrink-0" aria-hidden="true" />
            {t("ui.back", lang)}
          </ZButton>
          <ZButton
            tone="cta"
            onClick={() => {
              onHaptic();
              void copyText(open.summary, "ui.copied");
            }}
          >
            <Copy className="size-[13px] shrink-0" aria-hidden="true" />
            {t("ui.copy", lang)}
          </ZButton>
          <ZButton
            tone="soft"
            onClick={() => {
              onHaptic();
              void copyText(toWhatsAppFormat(open.summary), "ui.copiedWhatsApp");
            }}
          >
            <MessageCircle
              className="size-[13px] shrink-0"
              aria-hidden="true"
            />
            {t("ui.copyWhatsApp", lang)}
          </ZButton>
          <ZButton
            tone="soft"
            onClick={() => {
              onHaptic();
              void copyText(toTelegramFormat(open.summary), "ui.copiedTelegram");
            }}
          >
            <Send className="size-[13px] shrink-0" aria-hidden="true" />
            {t("ui.copyTelegram", lang)}
          </ZButton>
          <span className="flex-1" />
          <ZButton
            tone="coral"
            onClick={() => {
              onHaptic();
              onRemove(open.id);
              setOpenId(null);
            }}
          >
            <Trash2 className="size-[13px] shrink-0" aria-hidden="true" />
            {t("ui.historyDelete", lang)}
          </ZButton>
        </div>
        {/* El bloque de lectura es el pozo Lamé de SummaryText
            (r16·n3.8 sobre el well, cambio nº 7 de la ficha): la
            vista no lo envuelve dos veces. */}
        <SummaryText ref={detailPre} className="max-h-[50vh]">
          {open.summary}
        </SummaryText>
      </div>
    );
  }

  return (
    <>
      <ViewHead lang={lang} count={entries.length} />
      {entries.length === 0 ? (
        <Squircle
          radius={18}
          exponent={3.8}
          fill="var(--card)"
          stroke={HAIRLINE}
          className="flex flex-col items-center gap-2 px-6 py-[30px] text-center"
        >
          <Squircle
            as="span"
            radius={14}
            exponent={3.7}
            fill="var(--popover)"
            stroke={HAIRLINE}
            className="grid size-[52px] place-items-center"
          >
            <History
              className="relative size-6 text-muted-foreground"
              aria-hidden="true"
            />
          </Squircle>
          <div className="text-[14.5px] font-semibold">
            {t("ui.historyEmpty", lang)}
          </div>
          <p className="m-0 max-w-[46ch] text-sm leading-relaxed text-muted-foreground">
            {t("ui.historyEmptyHint", lang)}
          </p>
          {onEmptyCta && (
            <ZButton
              tone="cta"
              onClick={() => {
                onHaptic();
                onEmptyCta();
              }}
            >
              {t("ui.historyEmptyCta", lang)}
            </ZButton>
          )}
        </Squircle>
      ) : (
        <>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {entries.map((entry) => (
              <HistoryItem
                key={entry.id}
                entry={entry}
                lang={lang}
                onOpen={() => {
                  onHaptic();
                  setOpenId(entry.id);
                }}
              />
            ))}
          </ul>
          <div>
            <AlertDialog open={clearOpen} onOpenChange={handleClearOpenChange}>
              <AlertDialogTrigger asChild>
                <button
                  type="button"
                  onClick={onHaptic}
                  className="relative inline-flex items-center justify-center px-[13px] py-[7px] text-xs font-semibold text-subtle-foreground"
                >
                  {/* La silueta la dibuja el motor en una capa propia:
                      Squircle no compone como hijo de Slot (su ref de
                      medición es interna), así que el disparador es un
                      botón nativo y el Lamé va absoluto dentro, con el
                      envoltorio posicionado fuera del primitivo (la
                      cascada de su `relative` base ganaría al
                      `absolute` propio, como cazó el crítico de R3). */}
                  <span aria-hidden="true" className="absolute inset-0">
                    <Squircle
                      radius={12}
                      exponent={3.7}
                      fill="var(--fill-ghost)"
                      stroke={HAIRLINE}
                      className="h-full w-full"
                    />
                  </span>
                  <span className="relative z-[1] inline-flex items-center gap-1.5">
                    <Trash2
                      className="size-[13px] shrink-0"
                      aria-hidden="true"
                    />
                    {t("ui.historyClear", lang)}
                  </span>
                </button>
              </AlertDialogTrigger>
              <AlertDialogContent className="border-transparent bg-transparent p-0 shadow-none">
                {/* La superficie de la hoja es el asiento de cristal
                    modal (g-modal) compuesto en la vista sobre el
                    primitivo: el contenido de Radix queda como cáscara
                    de posicionado sin superficie propia. Los botones
                    son z-btn de la vista y cierran por el estado
                    controlado, equivalentes a Action/Cancel. */}
                <GlassSquircle variant="modal">
                  <div className="flex flex-col gap-3 p-5">
                    <AlertDialogHeader>
                      {/* El kicker coral de la preview sobre el
                          título: la hoja es una acción destructiva
                          y lo anuncia en la familia del error. */}
                      <div className="text-[9.5px] font-bold tracking-[0.11em] text-destructive uppercase">
                        {t("ui.historyClearKicker", lang)}
                      </div>
                      <AlertDialogTitle>
                        {t("ui.historyClear", lang)}
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        {t("ui.historyClearConfirm", lang)}
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <ZButton onClick={() => handleClearOpenChange(false)}>
                        {t("ui.cancel", lang)}
                      </ZButton>
                      <ZButton
                        tone="coral"
                        onClick={() => {
                          onHaptic();
                          onClear();
                          handleClearOpenChange(false);
                        }}
                      >
                        {t("ui.historyClear", lang)}
                      </ZButton>
                    </AlertDialogFooter>
                  </div>
                </GlassSquircle>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </>
      )}
    </>
  );
}
