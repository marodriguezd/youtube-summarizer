import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Copy, MessageCircle, TriangleAlert } from "lucide-react";

import { SUMMARY_MAX_CHARS, SUMMARY_MIN_CHARS } from "@/core/verify";
import { toWhatsAppFormat } from "@/core/whatsapp";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ExpressiveLoader } from "@/components/expressive-loader";
import {
  SummarizeError,
  summarizeVideo,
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
}

export interface StatusSignal {
  text: string;
  seq: number;
}

/** Primera línea del resumen sin markdown: el título del vídeo, como en el historial. */
function summaryTitle(summary: string, fallback: string): string {
  const first = summary.split("\n").find((line) => line.trim()) ?? "";
  return first.replace(/\*\*/g, "").trim() || fallback;
}

export function SummarizeView({
  lang,
  latest,
  statusSignal,
  getSettings,
  createHttp,
  onBeforeRun,
  onSaved,
  onHaptic,
}: {
  lang: string;
  latest: HistoryEntry | null;
  statusSignal: StatusSignal | null;
} & SummarizeViewDeps) {
  const [url, setUrl] = useState("");
  const [working, setWorking] = useState(false);
  const [longRun, setLongRun] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<SummarizeResult | null>(null);
  const [thumbVisible, setThumbVisible] = useState(true);
  const resultPre = useRef<HTMLPreElement>(null);

  // El feedback de copiado del historial llega por esta señal (la
  // línea de estado vive en esta vista, como en la interfaz vanilla).
  useEffect(() => {
    if (statusSignal) setStatus(statusSignal.text);
  }, [statusSignal]);

  const copyText = async (text: string, statusKey: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(t(statusKey, lang));
    } catch {
      // WebViews without clipboard permission: fall back to manual selection.
      const range = document.createRange();
      if (resultPre.current) range.selectNodeContents(resultPre.current);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      setStatus(t("ui.copyFallback", lang));
    }
  };

  const run = async (): Promise<void> => {
    setError("");
    setResult(null);
    setLongRun(false);
    setWorking(true);
    // Los ajustes pueden haberse editado sin «Guardar ajustes»:
    // main.ts los pliega y persiste antes de leerlos aquí.
    onBeforeRun();
    const settings = getSettings();
    try {
      const http = await createHttp();
      const stageText = (stage: SummarizeStage): void =>
        setStatus(
          t(
            stage === "transcript" ? "ui.stageTranscript" : "ui.stageSummary",
            lang,
          ),
        );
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
      setStatus(t(value.inBand ? "ui.readyInBand" : "ui.readyOutBand", lang));
      onSaved({
        id: newHistoryId(value.videoId),
        url: value.videoUrl,
        videoId: value.videoId,
        createdAt: new Date().toISOString(),
        summary: value.summary,
      });
    } catch (e) {
      setStatus("");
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

  const onCopy = (text: string, statusKey: string): void => {
    onHaptic();
    void copyText(text, statusKey);
  };

  return (
    <>
      <Card className="rounded-2xl">
        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          <Label
            htmlFor="url"
            className="text-xs font-semibold tracking-widest text-primary uppercase"
          >
            {t("ui.urlLabel", lang)}
          </Label>
          <div className="flex items-center gap-2">
            <Input
              id="url"
              type="text"
              inputMode="url"
              placeholder="https://www.youtube.com/watch?v=…"
              required
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              className="h-auto flex-1 px-3 py-[0.6rem] text-base"
            />
            <Button
              type="submit"
              disabled={working}
              className="h-auto rounded-full px-[1.1rem] py-[0.6rem] text-base leading-normal font-semibold hover:bg-primary disabled:pointer-events-auto disabled:opacity-60"
            >
              {t("ui.summarize", lang)}
            </Button>
          </div>
        </form>
      </Card>

      <div className="flex min-h-[1.2em] items-center gap-2">
        {working && <ExpressiveLoader />}
        <p role="status" aria-live="polite" className="m-0">
          {status}
        </p>
      </div>
      {working && longRun && (
        <p className="m-0 text-sm text-muted-foreground">
          {t("ui.longSummaryNote", lang)}
        </p>
      )}
      {error !== "" && (
        <p role="alert" className="m-0 whitespace-pre-wrap text-destructive">
          {error}
        </p>
      )}

      {result && (
        <Card className="rounded-2xl">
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
              <h2 className="text-[1.1rem]">{t("ui.resultTitle", lang)}</h2>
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
          <pre
            ref={resultPre}
            className="m-0 max-h-[50vh] overflow-auto rounded-xl border border-border/50 bg-background p-3 whitespace-pre-wrap break-words"
          >
            {result.summary}
          </pre>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="h-auto rounded-full px-[1.1rem] py-[0.6rem] text-base leading-normal font-semibold hover:bg-primary"
              onClick={() => onCopy(result.summary, "ui.copied")}
            >
              <Copy data-icon="inline-start" />
              {t("ui.copy", lang)}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-auto rounded-full px-[1.1rem] py-[0.6rem] text-base leading-normal font-semibold"
              onClick={() =>
                onCopy(toWhatsAppFormat(result.summary), "ui.copiedWhatsApp")
              }
            >
              <MessageCircle data-icon="inline-start" />
              {t("ui.copyWhatsApp", lang)}
            </Button>
          </div>
        </Card>
      )}

      {!result && latest && (
        <Card className="rounded-2xl">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold tracking-widest text-primary uppercase">
              {t("ui.resultTitle", lang)}
            </span>
            <span className="text-sm text-muted-foreground">
              {new Date(latest.createdAt).toLocaleString(lang)}
            </span>
          </div>
          <p className="m-0 font-semibold">
            {summaryTitle(latest.summary, latest.url)}
          </p>
          <pre className="m-0 max-h-40 overflow-auto rounded-xl border border-border/50 bg-background p-3 whitespace-pre-wrap break-words">
            {latest.summary}
          </pre>
        </Card>
      )}
    </>
  );
}
