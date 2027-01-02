import { useEffect, useState, type FormEvent } from "react";

import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { HAIRLINE, HAIRLINE_CTA } from "@/components/ui/lame";
import { Squircle } from "@/components/ui/squircle";
import { GROUP_LABEL } from "@/components/group-label";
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

// La receta de la preview aprobada para las etiquetas de campo:
// en los marcos de Ajustes son un div con la clase .t-sm de la
// preview (11 px) y el peso 600 en línea. (La ronda C3 las dejó a
// 13 px citando una regla label{…} que no existe como tal en la
// preview: era .stage-label, la etiqueta de la mesa de revisión,
// fuera de los marcos; el crítico fresco lo cazó y esta ronda lo
// corrige.) leading-none fija la métrica que la etiqueta tenía
// con Label a secas: FieldLabel aporta leading-snug de serie.
const FIELD_LABEL = "text-[11px] leading-none font-semibold";

// El campo desnudo dentro de su pozo: el Input pierde borde, fondo y
// margen propios (los pone la silueta Lamé que lo envuelve) y conserva
// su anillo de foco, que se dibuja sobre el borde del pozo.
const WELL_INPUT = "mt-0 border-0 bg-transparent focus-visible:border-transparent";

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
  const [saveHover, setSaveHover] = useState(false);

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
      {/* Cabecera de vista en gramática Zen: kicker con la etiqueta
          de navegación (sin el emoji del catálogo, como hace el
          piloto con las etiquetas) y titular Syne. La nota de la
          derecha de la preview no entra: su texto ya vive en el
          hint bajo el botón de guardar. */}
      <div className="px-0.5">
        {/* El kicker lleva la receta de la preview, la misma de las
            demás vistas: 9,5 px en negrita, tracking .11em, en el
            primario (la ronda de cierre alineó las tres cabeceras). */}
        <p className="text-[9.5px] font-bold tracking-[0.11em] text-primary uppercase">
          {t("ui.navSettings", lang).replace(/^[^\p{L}]+/u, "")}
        </p>
        <h2 className="font-display mt-[3px] text-[20px] leading-tight font-bold md:text-[21px]">
          {t("ui.settingsTitle", lang)}
        </h2>
      </div>

      {/* Un monolito por grupo (r18·n3.8 sobre --card): los campos se
          separan por ritmo (gap de 13px), no por cajas ni reglas. */}
      <Squircle
        radius={18}
        exponent={3.8}
        fill="var(--card)"
        stroke={HAIRLINE}
        className="p-[15px]"
      >
        <h2 className={GROUP_LABEL}>
          {t("ui.settingsGroupCredentials", lang)}
        </h2>
        <FieldGroup className="mt-3 gap-[13px]">
          <Field className="gap-1.5">
            <FieldLabel htmlFor="ng-email" className={FIELD_LABEL}>
              {t("ui.ngEmail", lang)}
            </FieldLabel>
            <Squircle
              radius={14}
              exponent={3.7}
              fill="var(--well)"
              stroke={HAIRLINE}
            >
              <Input
                id="ng-email"
                type="email"
                autoComplete="username"
                value={ngEmail}
                onChange={(event) => setNgEmail(event.target.value)}
                size="field"
                className={WELL_INPUT}
              />
            </Squircle>
          </Field>
          <Field className="gap-1.5">
            <FieldLabel htmlFor="ng-password" className={FIELD_LABEL}>
              {t("ui.ngPassword", lang)}
            </FieldLabel>
            <Squircle
              radius={14}
              exponent={3.7}
              fill="var(--well)"
              stroke={HAIRLINE}
            >
              <Input
                id="ng-password"
                type="password"
                autoComplete="current-password"
                value={ngPassword}
                onChange={(event) => setNgPassword(event.target.value)}
                size="field"
                className={WELL_INPUT}
              />
            </Squircle>
          </Field>
          <Field className="gap-1.5">
            <FieldLabel htmlFor="gemini-key" className={FIELD_LABEL}>
              {t("ui.geminiKey", lang)}
            </FieldLabel>
            <Squircle
              radius={14}
              exponent={3.7}
              fill="var(--well)"
              stroke={HAIRLINE}
            >
              <Input
                id="gemini-key"
                type="password"
                autoComplete="off"
                value={geminiApiKey}
                onChange={(event) => setGeminiApiKey(event.target.value)}
                size="field"
                className={WELL_INPUT}
              />
            </Squircle>
          </Field>
        </FieldGroup>
      </Squircle>

      <Squircle
        radius={18}
        exponent={3.8}
        fill="var(--card)"
        stroke={HAIRLINE}
        className="p-[15px]"
      >
        <h2 className={GROUP_LABEL}>
          {t("ui.settingsGroupPreferences", lang)}
        </h2>
        <FieldGroup className="mt-3 gap-[13px]">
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
      </Squircle>

      {/* El CTA de la vista: z-btn Lamé (r13·n3.7) en el tono CTA con
          su hairline; el hover pasa al --cta-hover de la ficha
          intercambiando el relleno del motor, como el rail hace con
          sus capas. */}
      <Squircle
        as="button"
        type="submit"
        radius={13}
        exponent={3.7}
        fill={saveHover ? "var(--cta-hover)" : "var(--cta)"}
        stroke={HAIRLINE_CTA}
        onMouseEnter={() => setSaveHover(true)}
        onMouseLeave={() => setSaveHover(false)}
        className="flex min-h-[46px] w-full cursor-pointer items-center justify-center text-[13px] font-semibold text-cta-foreground transition-transform active:scale-[0.99]"
      >
        <span>{t("ui.saveSettings", lang)}</span>
      </Squircle>
      <p className="m-0 text-sm text-muted-foreground">
        {t("ui.settingsHint", lang)}
      </p>
    </form>
  );
}
