// Where each person uses Sayd, and how they signed up (Yves, 20 Nov 2026: the admin user page shows how someone
// signed up and when they last used Sayd on each platform). Read from the X-Sayd-Version and X-Sayd-Device headers
// every app already sends; nothing new leaves the person's device.

import type { Env, User } from "./env";

export type Platform = "mac" | "windows" | "android" | "ios";

/** "Mac14,2, macOS 26.1" → mac, "PC X64, Windows 26100" → windows, "Android samsung SM-G970F" → android. */
export function platformOf(version: string | null, device: string | null): Platform | null {
  const d = `${device ?? ""} ${version ?? ""}`;
  if (/\bandroid\b/i.test(d)) return "android";
  if (/\b(iphone|ipad|ios)\b/i.test(d)) return "ios";
  if (/\bwindows\b/i.test(d)) return "windows";
  if (/\bmacos\b|^Mac/i.test(d)) return "mac";
  return null;
}

/**
 * Records use on a platform: last seen, version and device, and the sign-up platform for an account made in the
 * last day that doesn't have one yet. Called at most once an hour per sign-in (and when the version changes).
 */
export async function touchPlatform(env: Env, user: User, version: string | null, device: string | null, t: number): Promise<void> {
  const platform = platformOf(version, device);
  if (!platform) return;
  const steps = [
    env.DB.prepare(
      `INSERT INTO user_platforms (user_id, platform, app_version, device, first_seen, last_seen) VALUES (?1, ?2, ?3, ?4, ?5, ?5)
       ON CONFLICT (user_id, platform) DO UPDATE SET last_seen = excluded.last_seen,
         app_version = COALESCE(excluded.app_version, user_platforms.app_version), device = COALESCE(excluded.device, user_platforms.device)`
    ).bind(user.id, platform, version, device, t),
  ];
  if (!(user as User & { signup_platform?: string | null }).signup_platform && user.created_at > t - 86_400) {
    steps.push(
      env.DB.prepare("UPDATE users SET signup_platform = ?, signup_device = ?, signup_version = ? WHERE id = ? AND signup_platform IS NULL").bind(platform, device, version, user.id)
    );
  }
  await env.DB.batch(steps);
}
