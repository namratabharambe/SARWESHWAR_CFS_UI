/**
 * The task an operator has started and not finished, kept on this tablet (localStorage) across logout, so the next
 * login of the same user opens it again at the step they left. No imports, so login and the shell can read it without
 * loading the task list.
 */
const KEY = 'op-active-task';

export function activeTask(user: string): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return v && v.user === user ? String(v.id) : null;
  } catch {
    return null;
  }
}

export function setActiveTask(user: string, id: string | null): void {
  try {
    if (id) localStorage.setItem(KEY, JSON.stringify({ user, id }));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: nothing to resume */
  }
}

/** Who the remembered task belongs to: the user id from the token (stable), else the user name. */
export const operatorKey = (auth: { getUserId(): string; userName(): string }): string => auth.getUserId() || auth.userName();

export const LOGOUT_WARNING = 'Your task is not completed. Do you really want to logout?';
