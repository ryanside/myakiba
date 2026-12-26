/**
 * The query parameter in which a page names the account it shows. It is a parameter and not a
 * header, because a header of our own would add a preflight to every read a page on another of
 * the site's addresses sends, and a server that does not know it would refuse the request.
 */
export const SHOWN_ACCOUNT_PARAM = "account";

/** What a request answers when its page shows an account other than the one signed in. */
export const OTHER_ACCOUNT_STATUS = 412;
export const OTHER_ACCOUNT_MESSAGE =
  "Another account is signed in to this browser now. Reload the page.";

/** Whether the page that sent this request shows another account. One that names none never does. */
export function showsAnotherAccount(request: { readonly url: string }, userId: string): boolean {
  const shown = new URL(request.url).searchParams.get(SHOWN_ACCOUNT_PARAM);
  return shown !== null && shown !== userId;
}
