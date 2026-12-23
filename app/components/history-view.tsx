import { useRef, useState } from "react";
import {
  ArrowLeft,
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
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import type { HistoryEntry } from "@/ui/history";
import { t } from "@/ui/i18n";

export interface HistoryViewDeps {
  onRemove(id: string): void;
  onClear(): void;
  /** El feedback de copiado vive en la línea de estado de Resumir, como en la interfaz vanilla. */
  notifyStatus(text: string): void;
  onHaptic(): void;
}

/** Primera línea del resumen sin markdown: el título de la entrada, como en el historial vanilla. */
function entryTitle(entry: HistoryEntry): string {
  const first = entry.summary.split("\n").find((line) => line.trim()) ?? "";
  return first.replace(/\*\*/g, "").trim() || entry.url;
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
  return (
    <li>
      {/* La entrada es UN control (abre el detalle) con superficie de
          tarjeta: se compone con el Button del sistema en su variante
          outline — la que vive sobre bg-card — suprimiendo su borde
          (border-transparent: la tarjeta de la casa no lleva borde, y
          el botón desnudo anterior tampoco) y neutralizando la
          cromática de botón (altura fija, centrado, nowrap, text-sm
          font-medium) con las métricas exactas de la entrada. A cambio
          gana los estados del sistema: hover:bg-muted y el anillo de
          foco --ring de focus-visible. */}
      <Button
        type="button"
        variant="outline"
        onClick={onOpen}
        className="h-auto w-full items-start justify-start gap-3 rounded-2xl border-transparent px-4 py-3 text-left text-base font-normal whitespace-normal text-card-foreground"
      >
        {thumbVisible && (
          <img
            src={`https://i.ytimg.com/vi/${entry.videoId}/hqdefault.jpg`}
            alt=""
            className="w-28 shrink-0 rounded-lg"
            onError={() => setThumbVisible(false)}
          />
        )}
        <span className="flex min-w-0 flex-col items-start gap-1">
          <span className="font-bold">{entryTitle(entry)}</span>
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">
              {new Date(entry.createdAt).toLocaleString(lang)}
            </span>
            <Badge variant="outline" title={t("ui.charCountTitle", lang)}>
              {pyLen(entry.summary)}
            </Badge>
          </span>
        </span>
      </Button>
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
}: {
  lang: string;
  entries: HistoryEntry[];
} & HistoryViewDeps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const detailPre = useRef<HTMLPreElement>(null);
  const open = entries.find((e) => e.id === openId);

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
      <Card>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="action"
              onClick={() => {
                onHaptic();
                setOpenId(null);
              }}
            >
              <ArrowLeft data-icon="inline-start" />
              {t("ui.back", lang)}
            </Button>
            <Button
              type="button"
              size="action"
              className="hover:bg-primary"
              onClick={() => {
                onHaptic();
                void copyText(open.summary, "ui.copied");
              }}
            >
              <Copy data-icon="inline-start" />
              {t("ui.copy", lang)}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="action"
              onClick={() => {
                onHaptic();
                void copyText(toWhatsAppFormat(open.summary), "ui.copiedWhatsApp");
              }}
            >
              <MessageCircle data-icon="inline-start" />
              {t("ui.copyWhatsApp", lang)}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="action"
              onClick={() => {
                onHaptic();
                void copyText(toTelegramFormat(open.summary), "ui.copiedTelegram");
              }}
            >
              <Send data-icon="inline-start" />
              {t("ui.copyTelegram", lang)}
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="action"
              onClick={() => {
                onHaptic();
                onRemove(open.id);
                setOpenId(null);
              }}
            >
              <Trash2 data-icon="inline-start" />
              {t("ui.historyDelete", lang)}
            </Button>
          </div>
          <p className="m-0 text-sm text-muted-foreground">
            {new Date(open.createdAt).toLocaleString(lang)} · {open.url}
          </p>
          <pre
            ref={detailPre}
            className="m-0 max-h-[50vh] overflow-auto rounded-xl border border-border/50 bg-background p-3 whitespace-pre-wrap break-words"
          >
            {open.summary}
          </pre>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold tracking-widest text-primary uppercase">
          {t("ui.navHistory", lang).replace(/^[^\p{L}]+/u, "")}
        </h2>
        <Badge>
          <History />
          {entries.length}
        </Badge>
      </div>
      {entries.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <History />
            </EmptyMedia>
            <EmptyTitle>{t("ui.historyEmpty", lang)}</EmptyTitle>
          </EmptyHeader>
        </Empty>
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
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="action"
                  onClick={onHaptic}
                >
                  {t("ui.historyClear", lang)}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    {t("ui.historyClear", lang)}
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    {t("ui.historyClearConfirm", lang)}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel size="action" onClick={onHaptic}>
                    {t("ui.cancel", lang)}
                  </AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive"
                    size="action"
                    onClick={() => {
                      onHaptic();
                      onClear();
                    }}
                  >
                    {t("ui.historyClear", lang)}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </>
      )}
    </>
  );
}
