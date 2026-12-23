/**
 * Lets the page on screen have a say before the person signs out. Moving to another page is
 * asked by the router's own blocker; signing out has to ask earlier, while saving still works.
 */
type Guard = () => Promise<boolean>;
let guard: Guard | undefined;

export function guardLeaving(ask: Guard) {
  guard = ask;
  return () => {
    if (guard === ask) guard = undefined;
  };
}

export const mayLeave = async () => (guard ? guard() : true);
