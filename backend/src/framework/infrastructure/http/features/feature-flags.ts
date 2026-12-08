type Environment = Readonly<Record<string, string | undefined>>;

/**
 * Which startup-toggled sections this instance runs (ADR 0012). Read once at
 * boot from the environment; an unreadable value fails the boot rather than
 * silently meaning "off".
 */
export class FeatureFlags {
  private constructor(readonly finance: boolean) {}

  static fromEnvironment(env: Environment): FeatureFlags {
    return new FeatureFlags(flag(env, 'FINANCE_ENABLED'));
  }
}

function flag(env: Environment, key: string): boolean {
  const value = env[key];
  if ([undefined, '', 'false'].includes(value)) return false;
  if (value === 'true') return true;
  throw new Error(`${key} must be "true" or "false", not "${value}"`);
}
