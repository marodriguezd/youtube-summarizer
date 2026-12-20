import { useEffect, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { LanguageMenu } from "@/components/language-menu";
import { t } from "@/ui/i18n";
import type { AppSettings } from "@/ui/settings";

export interface SettingsViewDeps {
  /** Guardar: main.ts pliega el formulario, reaplica el idioma y persiste con aviso. */
  onSave(): void;
  /** El idioma se pliega, se reaplica y se persiste al momento, como en la interfaz vanilla. */
  onLanguageSelect(code: string): void;
  onHaptic(): void;
}

const GROUP_LABEL =
  "text-xs font-semibold tracking-widest text-primary uppercase";
const FIELD_LABEL = "text-base font-semibold";
const FIELD_INPUT = "h-auto px-3 py-[0.6rem] text-base";

export function SettingsView({
  lang,
  settings,
  formRef,
  onSave,
  onLanguageSelect,
  onHaptic,
}: {
  lang: string;
  settings: AppSettings;
  /** main.ts lee el formulario vivo por esta referencia (su readSettingsForm). */
  formRef: { current: AppSettings };
} & SettingsViewDeps) {
  const [ngEmail, setNgEmail] = useState(settings.ngEmail);
  const [ngPassword, setNgPassword] = useState(settings.ngPassword);
  const [geminiApiKey, setGeminiApiKey] = useState(settings.geminiApiKey);
  const [language, setLanguage] = useState(settings.outputLanguage);

  // Los ajustes cargados se vuelcan en el formulario al montar (el
  // fillSettingsForm de la interfaz vanilla); main.ts solo empuja un
  // objeto nuevo en el arranque, así que lo tecleado no se pisa.
  useEffect(() => {
    setNgEmail(settings.ngEmail);
    setNgPassword(settings.ngPassword);
    setGeminiApiKey(settings.geminiApiKey);
    setLanguage(settings.outputLanguage);
  }, [settings]);

  // El formulario vivo queda legible para main.ts tras cada render.
  useEffect(() => {
    formRef.current = {
      ngEmail,
      ngPassword,
      geminiApiKey,
      outputLanguage: language,
    };
  });

  const onSubmit = (event: FormEvent): void => {
    event.preventDefault();
    onHaptic();
    onSave();
  };

  const selectLanguage = (code: string): void => {
    setLanguage(code);
    onLanguageSelect(code);
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <Card className="rounded-2xl">
        <CardContent className="flex flex-col gap-3">
          <span className={GROUP_LABEL}>
            {t("ui.settingsGroupCredentials", lang)}
          </span>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ng-email" className={FIELD_LABEL}>
              {t("ui.ngEmail", lang)}
            </Label>
            <Input
              id="ng-email"
              type="email"
              autoComplete="username"
              value={ngEmail}
              onChange={(event) => setNgEmail(event.target.value)}
              className={FIELD_INPUT}
            />
          </div>
          <Separator className="bg-border/50" />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ng-password" className={FIELD_LABEL}>
              {t("ui.ngPassword", lang)}
            </Label>
            <Input
              id="ng-password"
              type="password"
              autoComplete="current-password"
              value={ngPassword}
              onChange={(event) => setNgPassword(event.target.value)}
              className={FIELD_INPUT}
            />
          </div>
          <Separator className="bg-border/50" />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="gemini-key" className={FIELD_LABEL}>
              {t("ui.geminiKey", lang)}
            </Label>
            <Input
              id="gemini-key"
              type="password"
              autoComplete="off"
              value={geminiApiKey}
              onChange={(event) => setGeminiApiKey(event.target.value)}
              className={FIELD_INPUT}
            />
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl">
        <CardContent className="flex flex-col gap-3">
          <span className={GROUP_LABEL}>
            {t("ui.settingsGroupPreferences", lang)}
          </span>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="output-language" className={FIELD_LABEL}>
              {t("ui.language", lang)}
            </Label>
            <LanguageMenu
              value={language}
              onSelect={selectLanguage}
              onToggle={onHaptic}
            />
          </div>
        </CardContent>
      </Card>

      <Button
        type="submit"
        className="h-auto w-full rounded-full px-[1.1rem] py-[0.6rem] text-base leading-normal font-semibold hover:bg-primary"
      >
        {t("ui.saveSettings", lang)}
      </Button>
      <p className="m-0 text-sm text-muted-foreground">
        {t("ui.settingsHint", lang)}
      </p>
    </form>
  );
}
