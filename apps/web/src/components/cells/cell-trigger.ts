export const CELL_TRIGGER_CLASS_NAME =
  "-mx-2 w-[calc(100%+1rem)] rounded-lg px-[calc(--spacing(2)-1px)] press-none focus-visible:ring-inset";

export const CELL_EDITOR_CLASS_NAME = `${CELL_TRIGGER_CLASS_NAME} h-8 border-0 px-2 bg-muted text-base text-foreground shadow-none ring-1 ring-ring ring-inset focus-visible:ring-1 focus-visible:ring-ring md:pointer-fine:text-sm dark:bg-muted [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`;

export const QUIET_SELECT_TRIGGER_CLASS_NAME = `${CELL_TRIGGER_CLASS_NAME} border-transparent bg-transparent dark:bg-transparent hover:border-input dark:hover:bg-input/30 focus-visible:border-ring data-popup-open:border-input dark:data-popup-open:bg-input/30 [&>svg]:opacity-0 hover:[&>svg]:opacity-100 focus-visible:[&>svg]:opacity-100 data-popup-open:[&>svg]:opacity-100`;
