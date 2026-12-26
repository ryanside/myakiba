import { revalidateLogic } from "@tanstack/react-form";
import type { ValidationLogicFn } from "@tanstack/react-form";

/**
 * Runs a field's `onDynamic` check when the field loses focus and on submit, and on every change
 * while the field shows an error. `revalidateLogic` on its own checks changes only after a submit,
 * so an error from a blur would stay, and keep the form from submitting, until the next blur.
 */
export const recheckShownErrors: ValidationLogicFn = (props) => {
  const { fieldName } = props.event;
  const showsError =
    fieldName !== undefined && props.form.getFieldMeta(fieldName)?.isValid === false;
  const mode = showsError ? "change" : "blur";
  return revalidateLogic({ mode, modeAfterSubmission: mode })(props);
};
