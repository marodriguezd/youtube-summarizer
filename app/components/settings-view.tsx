import { useEffect, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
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
// leading-none fija la métrica que la etiqueta tenía con Label a secas:
// FieldLabel aporta leading-snug de serie y la receta de la casa manda.
const FIELD_LABEL = "text-base leading-none font-semibold";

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
      <Card className="gap-3">
        <CardHeader>
          <CardTitle asChild className={GROUP_LABEL}>
            <h2>{t("ui.settingsGroupCredentials", lang)}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <FieldGroup className="gap-3">
            <Field className="gap-1.5">
              <FieldLabel htmlFor="ng-email" className={FIELD_LABEL}>
                {t("ui.ngEmail", lang)}
              </FieldLabel>
              <Input
                id="ng-email"
                type="email"
                autoComplete="username"
                value={ngEmail}
                onChange={(event) => setNgEmail(event.target.value)}
                size="field"
              />
            </Field>
            <Separator className="bg-border/50" />
            <Field className="gap-1.5">
              <FieldLabel htmlFor="ng-password" className={FIELD_LABEL}>
                {t("ui.ngPassword", lang)}
              </FieldLabel>
              <Input
                id="ng-password"
                type="password"
                autoComplete="current-password"
                value={ngPassword}
                onChange={(event) => setNgPassword(event.target.value)}
                size="field"
              />
            </Field>
            <Separator className="bg-border/50" />
            <Field className="gap-1.5">
              <FieldLabel htmlFor="gemini-key" className={FIELD_LABEL}>
                {t("ui.geminiKey", lang)}
              </FieldLabel>
              <Input
                id="gemini-key"
                type="password"
                autoComplete="off"
                value={geminiApiKey}
                onChange={(event) => setGeminiApiKey(event.target.value)}
                size="field"
              />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card className="gap-3">
        <CardHeader>
          <CardTitle asChild className={GROUP_LABEL}>
            <h2>{t("ui.settingsGroupPreferences", lang)}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <FieldGroup className="gap-3">
            <Field className="gap-1.5">
              <FieldLabel htmlFor="output-language" className={FIELD_LABEL}>
                {t("ui.language", lang)}
              </FieldLabel>
              <LanguageMenu
                value={language}
                onSelect={selectLanguage}
                onToggle={onHaptic}
              />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Button
        type="submit"
        size="action"
        className="w-full hover:bg-primary"
      >
        {t("ui.saveSettings", lang)}
      </Button>
      <p className="m-0 text-sm text-muted-foreground">
        {t("ui.settingsHint", lang)}
      </p>
    </form>
  );
}
