/** How a spec finds and uses an activity's three-way choice, by the names a person reads. */

const text = (element: Element | null | undefined) =>
  element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

/** The toggle group whose accessible name (`aria-labelledby`) is exactly the activity's name. */
export function choiceGroup(root: ParentNode, activity: string): HTMLElement | undefined {
  return Array.from(root.querySelectorAll<HTMLElement>('mat-button-toggle-group')).find((group) => {
    const id = group.getAttribute('aria-labelledby');
    return id !== null && text(root.querySelector(`#${id}`)) === activity;
  });
}

export function toggle(
  root: ParentNode,
  activity: string,
  name: string,
): HTMLButtonElement | undefined {
  return Array.from(choiceGroup(root, activity)?.querySelectorAll('button') ?? []).find(
    (button) => text(button) === name,
  );
}

/** The name of the toggle that is checked in the activity's group. */
export function chosen(root: ParentNode, activity: string): string {
  return text(choiceGroup(root, activity)?.querySelector('button[aria-checked="true"]'));
}
