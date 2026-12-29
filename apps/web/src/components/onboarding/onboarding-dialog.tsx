import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "@tanstack/react-form";
import { z } from "zod";
import { HugeiconsIcon } from "@hugeicons/react";
import Loading03Icon from "@hugeicons/core-free-icons/Loading03Icon";
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";

import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Stepper,
  StepperContent,
  StepperIndicator,
  StepperItem,
  StepperNav,
  StepperPanel,
  StepperTrigger,
} from "@/components/reui/stepper";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CurrencySelect } from "@/components/currency-select";
import { useResourceMutation } from "@/data/client";
import { settings } from "@/data/resources/settings";
import { useOnboarding } from "@/hooks/use-onboarding";
import { formatDateOnlyForDisplay } from "@/lib/date-display";
import { localeFormats } from "@/lib/locale";
import { cn } from "@/lib/utils";
import { USERNAME_LENGTH } from "@/components/auth/username-length";
import { ExtensionStep } from "@/components/onboarding/extension-step";
import {
  ExtensionNotice,
  pickExtensionCopy,
  pickHowTo,
} from "@/components/extension/extension-notice";
import { extensionAvailability } from "@/lib/extension-availability";
import { useExtensionStatus } from "@/lib/extension-gate";
import { useUsernameCheck } from "@/hooks/use-username-check";
import { CURRENCIES, DATE_FORMATS } from "@myakiba/contracts/shared/constants";
import { isGeneratedUsername } from "@myakiba/contracts/shared/generated-username";
import { getRouteApi, useNavigate, useRouter } from "@tanstack/react-router";
import { formSubmitHandler, runSubmit } from "@/lib/form-submit";
import { NextIcon, PreviousIcon } from "@/lib/icons";

type StepId = "preferences" | "extension" | "add";

type StepMeta = {
  readonly id: StepId;
  readonly step: number;
  readonly eyebrow: string;
  readonly title: string;
  readonly description?: string;
};

const STEPS: readonly [StepMeta, ...StepMeta[]] = [
  {
    id: "preferences",
    step: 1,
    eyebrow: "Preferences",
    title: "Welcome to myakiba.",
  },
  {
    id: "extension",
    step: 2,
    eyebrow: "Extension",
    title: "Install the myakiba extension.",
    description: "It adds items to myakiba from their MyFigureCollection pages.",
  },
  {
    id: "add",
    step: 3,
    eyebrow: "Add items",
    title: "Pick your first items.",
  },
];

const FIRST_STEP = 1;
const LAST_STEP = STEPS.length;
const EXTENSION_STEP = STEPS.find((meta) => meta.id === "extension")?.step ?? FIRST_STEP;
const SEEN_WHEN_SESSION_LACKS_FIELD = true;
const SAVE_FAILED = "Couldn't save onboarding.";
const USERNAME_SCHEMA = z
  .string()
  .min(USERNAME_LENGTH.min, `Username must be at least ${USERNAME_LENGTH.min} characters`)
  .max(USERNAME_LENGTH.max, `Username must be at most ${USERNAME_LENGTH.max} characters`);
const PANEL_MIN_HEIGHT = "min-h-[440px]";
const EASE_OUT = "ease-[cubic-bezier(0.23,1,0.32,1)]";
const ENTER_TRANSITION = `transition-[opacity,translate,filter] duration-200 ${EASE_OUT} starting:opacity-0 starting:translate-y-(--rise) starting:blur-[2px]`;

const appRouteApi = getRouteApi("/(app)");

const OpenOnboardingContext = createContext<(() => void) | null>(null);

function useOpenOnboarding(): () => void {
  const openOnboarding = use(OpenOnboardingContext);
  if (!openOnboarding) throw new Error("useOpenOnboarding needs an OnboardingProvider above it.");
  return openOnboarding;
}

type OnboardingProviderProps = {
  readonly children: React.ReactNode;
};

function OnboardingProvider({ children }: OnboardingProviderProps) {
  const { session } = appRouteApi.useRouteContext();
  const hasSeenOnboarding = session.user.hasSeenOnboarding ?? SEEN_WHEN_SESSION_LACKS_FIELD;
  const isNewAccount = !hasSeenOnboarding;
  const { reopenAtExtensionStep, setExtensionStepOpen } = useOnboarding();
  const [open, setOpen] = useState(isNewAccount || reopenAtExtensionStep);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [currentStep, setCurrentStep] = useState(
    reopenAtExtensionStep ? EXTENSION_STEP : FIRST_STEP,
  );

  const router = useRouter();
  const navigate = useNavigate();
  const { run: updateUser } = useResourceMutation(settings.updateUser);
  const usernameCheck = useUsernameCheck();
  const sessionUsername = session.user.username ?? "";
  const sessionCurrency = session.user.currency;
  const sessionDateFormat = session.user.dateFormat;
  const needsUsername = isGeneratedUsername(sessionUsername);
  const startingValues = useMemo(() => {
    const savedFormats = { currency: sessionCurrency, dateFormat: sessionDateFormat };
    return {
      username: needsUsername ? "" : sessionUsername,
      ...(isNewAccount ? localeFormats(navigator.language, savedFormats) : savedFormats),
    };
  }, [needsUsername, sessionUsername, isNewAccount, sessionCurrency, sessionDateFormat]);

  const currentMeta = STEPS.find((meta) => meta.step === currentStep) ?? STEPS[0];
  const isFirst = currentStep === FIRST_STEP;
  const isLast = currentStep === LAST_STEP;

  const atExtensionStep = open && currentMeta.id === "extension";
  const lastWrittenExtensionStep = useRef(atExtensionStep);
  useEffect(() => {
    if (lastWrittenExtensionStep.current === atExtensionStep) return;
    lastWrittenExtensionStep.current = atExtensionStep;
    setExtensionStepOpen(atExtensionStep);
  }, [atExtensionStep, setExtensionStepOpen]);

  const showStep = (step: number) => {
    dialogRef.current?.scrollTo(0, 0);
    setCurrentStep(step);
  };
  const advance = () => showStep(currentStep + 1);

  const form = useForm({
    defaultValues: startingValues,
    onSubmit: async ({ value }) => {
      const changes = {
        ...(needsUsername && { username: value.username.trim() }),
        ...(value.currency !== sessionCurrency && { currency: value.currency }),
        ...(value.dateFormat !== sessionDateFormat && { dateFormat: value.dateFormat }),
        ...(isNewAccount && { hasSeenOnboarding: true }),
      };
      if (Object.keys(changes).length === 0) {
        advance();
        return;
      }

      const updated = await updateUser({ changes, fallback: "Couldn't save preferences." });
      if (updated.isErr()) return;
      await router.invalidate();
      advance();
    },
    validators: {
      onSubmit: z.object({
        username: needsUsername ? USERNAME_SCHEMA : z.string(),
        currency: z.enum(CURRENCIES),
        dateFormat: z.enum(DATE_FORMATS),
      }),
    },
  });

  const close = useCallback(async () => {
    setOpen(false);
    setCurrentStep(FIRST_STEP);
    if (!isNewAccount) return;
    await updateUser({ changes: { hasSeenOnboarding: true }, fallback: SAVE_FAILED });
  }, [isNewAccount, updateUser]);

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!next) return close();
      form.reset(startingValues);
      setOpen(true);
    },
    [close, form, startingValues],
  );

  const openOnboarding = useCallback(() => handleOpenChange(true), [handleOpenChange]);

  const handleBack = () => showStep(currentStep - 1);

  const handleContinue = async () => {
    if (currentMeta.id === "preferences") {
      await runSubmit(() => form.handleSubmit());
      return;
    }
    if (!isLast) {
      advance();
      return;
    }
    await close();
    await navigate({ to: "/add" });
  };

  return (
    <OpenOnboardingContext value={openOnboarding}>
      {children}
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          ref={dialogRef}
          className="sm:max-w-xl gap-0 p-0 bg-background/80 backdrop-blur-sm"
          showCloseButton={false}
        >
          <Stepper value={currentStep}>
            <StepperNav className="flex gap-1.5 px-6 pt-5">
              {STEPS.map((meta) => (
                <StepperItem key={meta.id} step={meta.step} className="flex-1 overflow-hidden">
                  <StepperTrigger className="w-full">
                    <StepperIndicator
                      className={cn(
                        "h-1 w-full rounded-full! bg-muted",
                        `transition-colors duration-400 ${EASE_OUT}`,
                        "data-[state=active]:bg-foreground data-[state=completed]:bg-foreground",
                      )}
                    >
                      <span className="sr-only">{meta.eyebrow}</span>
                    </StepperIndicator>
                  </StepperTrigger>
                </StepperItem>
              ))}
            </StepperNav>

            <StepperPanel className={cn("px-6 pt-5 pb-5", PANEL_MIN_HEIGHT)}>
              {STEPS.map((meta) => (
                <StepperContent
                  key={meta.id}
                  value={meta.step}
                  className={cn("flex flex-col gap-5", ENTER_TRANSITION)}
                >
                  <StepHeader meta={meta} />
                  {meta.id === "preferences" ? (
                    <form onSubmit={formSubmitHandler(form)} className="flex flex-col gap-4">
                      {needsUsername ? (
                        <form.Field
                          name="username"
                          asyncDebounceMs={1000}
                          validators={{
                            onChangeAsync: async ({ value }) => {
                              if (
                                value.length < USERNAME_LENGTH.min ||
                                value.length > USERNAME_LENGTH.max
                              )
                                return;
                              if (value === sessionUsername) return;
                              return usernameCheck.problemWith(value);
                            },
                            onBlur: USERNAME_SCHEMA,
                          }}
                          listeners={{
                            onChange: ({ fieldApi }) =>
                              fieldApi.state.meta.errorMap.onBlur
                                ? fieldApi.validate("blur")
                                : undefined,
                          }}
                        >
                          {(field) => (
                            <div className="flex flex-col gap-1.5">
                              <Label htmlFor={field.name}>Username</Label>
                              <Input
                                id={field.name}
                                name={field.name}
                                type="text"
                                autoComplete="username"
                                value={field.state.value}
                                onBlur={field.handleBlur}
                                onChange={(event) => field.handleChange(event.target.value)}
                                maxLength={USERNAME_LENGTH.max}
                              />
                              <FieldError className="text-xs" errors={field.state.meta.errors} />
                              <p
                                role="status"
                                className="text-xs text-muted-foreground empty:-mt-1.5"
                              >
                                {usernameCheck.noticeFor(field.state.value)}
                              </p>
                            </div>
                          )}
                        </form.Field>
                      ) : null}

                      <form.Field name="currency">
                        {(field) => (
                          <div className="flex flex-col gap-2">
                            <Label htmlFor={field.name}>Currency</Label>
                            <CurrencySelect
                              id={field.name}
                              value={field.state.value}
                              onValueChange={field.handleChange}
                              onBlur={field.handleBlur}
                              invalid={!field.state.meta.isValid}
                            />
                            <FieldError className="text-xs" errors={field.state.meta.errors} />
                          </div>
                        )}
                      </form.Field>

                      <form.Field name="dateFormat">
                        {(field) => (
                          <div className="flex flex-col gap-2">
                            <div className="flex flex-col gap-1">
                              <Label id={`${field.name}-label`}>Date format</Label>
                              <span className="text-xs text-muted-foreground">
                                e.g. {formatDateOnlyForDisplay(new Date(), field.state.value)}
                              </span>
                            </div>
                            <ToggleGroup
                              aria-labelledby={`${field.name}-label`}
                              variant="outline"
                              spacing={1}
                              value={[field.state.value]}
                              onValueChange={(next) => {
                                const dateFormat = DATE_FORMATS.find(
                                  (format) => format === next[0],
                                );
                                if (dateFormat) field.handleChange(dateFormat);
                              }}
                              className="flex-wrap"
                            >
                              {DATE_FORMATS.map((option) => (
                                <ToggleGroupItem key={option} value={option}>
                                  {option}
                                </ToggleGroupItem>
                              ))}
                            </ToggleGroup>
                            <FieldError className="text-xs" errors={field.state.meta.errors} />
                          </div>
                        )}
                      </form.Field>
                    </form>
                  ) : null}
                  {meta.id === "extension" ? <ExtensionStep /> : null}
                  {meta.id === "add" ? <NextAction /> : null}
                </StepperContent>
              ))}
            </StepperPanel>

            <form.Subscribe
              selector={(state) => ({
                isSubmitting: state.isSubmitting,
                canSubmit: state.canSubmit,
              })}
            >
              {({ isSubmitting, canSubmit }) => (
                <StepFooter
                  isFirst={isFirst}
                  isLast={isLast}
                  isSaving={isSubmitting}
                  canContinue={currentMeta.id !== "preferences" || canSubmit}
                  onBack={handleBack}
                  onContinue={handleContinue}
                  onSkip={close}
                />
              )}
            </form.Subscribe>
          </Stepper>
        </DialogContent>
      </Dialog>
    </OpenOnboardingContext>
  );
}

type StepHeaderProps = {
  readonly meta: StepMeta;
};

function StepHeader({ meta }: StepHeaderProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="eyebrow">{meta.eyebrow}</div>
      <DialogTitle className="tracking-tight text-xl leading-tight font-medium">
        {meta.title}
      </DialogTitle>
      {meta.description ? <DialogDescription>{meta.description}</DialogDescription> : null}
    </div>
  );
}

function NextAction() {
  const status = useExtensionStatus();
  switch (status.kind) {
    case "checking":
      return null;
    case "absent":
      return <ExtensionNotice copy={pickExtensionCopy(extensionAvailability())} />;
    case "outdated":
      return <ExtensionStep />;
    case "ready":
      return <p className="text-pretty text-sm">{pickHowTo("on the Add page")}</p>;
  }
}

type StepFooterProps = {
  readonly isFirst: boolean;
  readonly isLast: boolean;
  readonly isSaving: boolean;
  readonly canContinue: boolean;
  readonly onBack: () => void;
  readonly onContinue: () => void;
  readonly onSkip: () => void;
};

function StepFooter({
  isFirst,
  isLast,
  isSaving,
  canContinue,
  onBack,
  onContinue,
  onSkip,
}: StepFooterProps) {
  const getContinueIcon = () => {
    if (isSaving) return Loading03Icon;
    if (isLast) return Tick02Icon;
    return NextIcon;
  };
  const continueIcon = getContinueIcon();
  const skipLabel = "Close";

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-background px-4 py-3">
      <Button variant="ghost" onClick={onSkip} disabled={isSaving}>
        {skipLabel}
      </Button>
      <div className="ml-auto flex items-center gap-2">
        {!isFirst && (
          <Button variant="outline" onClick={onBack} disabled={isSaving}>
            <HugeiconsIcon icon={PreviousIcon} data-icon="inline-start" strokeWidth={2} />
            Back
          </Button>
        )}
        <Button onClick={onContinue} disabled={isSaving || !canContinue}>
          {isLast ? "Get started" : "Continue"}
          <HugeiconsIcon
            icon={continueIcon}
            data-icon="inline-end"
            strokeWidth={2}
            className={cn(isSaving && "animate-spin")}
          />
        </Button>
      </div>
    </div>
  );
}

export { OnboardingProvider, useOpenOnboarding };
