import { useRef, useState } from "react";
import {
  ArrowLeft,
  Copy,
  History,
  MessageCircle,
  Trash2,
} from "lucide-react";

import { pyLen } from "@/core/verify";
import { toWhatsAppFormat } from "@/core/whatsapp";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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

const ACTION_BUTTON =
  "h-auto rounded-full px-[1.1rem] py-[0.6rem] text-base leading-normal font-semibold";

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
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full cursor-pointer items-start gap-3 rounded-2xl bg-card px-4 py-3 text-left whitespace-normal text-card-foreground"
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
      </button>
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
      <Card className="rounded-2xl">
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className={ACTION_BUTTON}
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
              className={`${ACTION_BUTTON} hover:bg-primary`}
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
              className={ACTION_BUTTON}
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
              variant="destructive"
              className={ACTION_BUTTON}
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
        <span className="text-xs font-semibold tracking-widest text-primary uppercase">
          {t("ui.navHistory", lang).replace(/^[^\p{L}]+/u, "")}
        </span>
        <Badge>
          <History />
          {entries.length}
        </Badge>
      </div>
      {entries.length === 0 ? (
        <p className="m-0 text-sm text-muted-foreground">
          {t("ui.historyEmpty", lang)}
        </p>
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
            <Button
              type="button"
              variant="outline"
              className={ACTION_BUTTON}
              onClick={() => {
                onHaptic();
                if (!window.confirm(t("ui.historyClearConfirm", lang))) return;
                onClear();
              }}
            >
              {t("ui.historyClear", lang)}
            </Button>
          </div>
        </>
      )}
    </>
  );
}
