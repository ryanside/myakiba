import { createContext, useContext } from "react";
import type { HTMLAttributes } from "react";

import { cn } from "@/lib/utils";

type StepState = "active" | "completed" | "inactive";

const StepperContext = createContext<number | undefined>(undefined);
const StepItemContext = createContext<StepState | undefined>(undefined);

function useStepper() {
  const activeStep = useContext(StepperContext);
  if (activeStep === undefined) throw new Error("useStepper must be used within a Stepper");
  return activeStep;
}

function useStepItem() {
  const state = useContext(StepItemContext);
  if (!state) throw new Error("useStepItem must be used within a StepperItem");
  return state;
}

interface StepperProps extends HTMLAttributes<HTMLDivElement> {
  value: number;
}

function Stepper({ value, className, children, ...props }: StepperProps) {
  return (
    <StepperContext.Provider value={value}>
      <div
        data-slot="stepper"
        className={cn("w-full", className)}
        data-orientation="horizontal"
        {...props}
      >
        {children}
      </div>
    </StepperContext.Provider>
  );
}

interface StepperItemProps extends React.HTMLAttributes<HTMLDivElement> {
  step: number;
}

function StepperItem({ step, className, children, ...props }: StepperItemProps) {
  const activeStep = useStepper();

  const getStepState = (): StepState => {
    if (step < activeStep) return "completed";
    if (activeStep === step) return "active";
    return "inactive";
  };
  const state = getStepState();

  return (
    <StepItemContext.Provider value={state}>
      <div
        data-slot="stepper-item"
        aria-current={state === "active" ? "step" : undefined}
        className={cn(
          "group/step flex items-center justify-center not-last:flex-1 group-data-[orientation=horizontal]/stepper-nav:flex-row group-data-[orientation=vertical]/stepper-nav:flex-col",
          className,
        )}
        data-state={state}
        {...props}
      >
        {children}
      </div>
    </StepItemContext.Provider>
  );
}

function StepperTrigger({ children, className }: React.ComponentProps<"span">) {
  const state = useStepItem();

  return (
    <span data-slot="stepper-trigger" data-state={state} className={className}>
      {children}
    </span>
  );
}

function StepperIndicator({ children, className }: React.ComponentProps<"div">) {
  const state = useStepItem();

  return (
    <div
      data-slot="stepper-indicator"
      data-state={state}
      className={cn(
        "border-background bg-accent text-accent-foreground data-[state=completed]:bg-primary data-[state=completed]:text-primary-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground relative flex size-6 shrink-0 items-center justify-center overflow-hidden",
        "rounded-full text-xs",
        className,
      )}
    >
      <div className="absolute">{children}</div>
    </div>
  );
}

function StepperNav({ children, className }: React.ComponentProps<"nav">) {
  const activeStep = useStepper();

  return (
    <nav
      data-slot="stepper-nav"
      data-state={activeStep}
      data-orientation="horizontal"
      className={cn(
        "group/stepper-nav inline-flex data-[orientation=horizontal]:w-full data-[orientation=horizontal]:flex-row data-[orientation=vertical]:flex-col",
        className,
      )}
    >
      {children}
    </nav>
  );
}

function StepperPanel({ children, className }: React.ComponentProps<"div">) {
  const activeStep = useStepper();

  return (
    <div data-slot="stepper-panel" data-state={activeStep} className={cn("w-full", className)}>
      {children}
    </div>
  );
}

interface StepperContentProps extends React.ComponentProps<"div"> {
  value: number;
}

function StepperContent({ value, children, className }: StepperContentProps) {
  const activeStep = useStepper();

  if (value !== activeStep) return null;

  return (
    <div data-slot="stepper-content" data-state={activeStep} className={cn("w-full", className)}>
      {children}
    </div>
  );
}

export {
  Stepper,
  StepperItem,
  StepperTrigger,
  StepperIndicator,
  StepperPanel,
  StepperContent,
  StepperNav,
  type StepperProps,
  type StepperItemProps,
  type StepperContentProps,
};
