const env = import.meta.env;

/**
 * Personal-site configuration. The whole app is scoped to one Steem account
 * (`ownerAccount`): the feed is that account's blog, /about is that account's
 * profile, and only that account may publish from /write.
 */
export const siteConfig = {
  name: (env.VITE_SITE_NAME as string) || 'Blaze Blogs',
  ownerAccount: ((env.VITE_OWNER_ACCOUNT as string) || 'blaze.apps').trim().toLowerCase(),
  /** How the owner is named in the UI, e.g. "Shared by Blaze Apps" on resteems */
  ownerName: (env.VITE_OWNER_NAME as string) || 'Blaze Apps',
  siteUrl: ((env.VITE_SITE_URL as string) || '').replace(/\/$/, ''),
  /** Meta description of the home page (keep index.html's in step) */
  description:
    (env.VITE_SITE_DESCRIPTION as string) ||
    `The personal blog of @${((env.VITE_OWNER_ACCOUNT as string) || 'blaze.apps').trim().toLowerCase()} on the Steem blockchain.`,
  rpcNodes: ((env.VITE_STEEM_RPC_NODES as string) || 'https://api.steemit.com')
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean),
  rpcTimeout: Number(env.VITE_STEEM_RPC_TIMEOUT) || 8000,
  /** Steem front end that outbound profile and community links open in */
  frontendUrl: ((env.VITE_STEEM_FRONTEND_URL as string) || 'https://blazedit.xyz').replace(/\/$/, ''),
  /** A-ADS ad unit id for the right-hand column; '' turns the ad off */
  adsUnit: ((env.VITE_AADS_UNIT as string | undefined) ?? '2464184').trim(),
};

/** Profile page on the Steem front end, e.g. https://blazedit.xyz/blaze.apps */
export function frontendProfileUrl(account: string): string {
  return `${siteConfig.frontendUrl}/${account}`;
}

/** Community page on the Steem front end, e.g. https://blazedit.xyz/community/hive-196917 */
export function frontendCommunityUrl(id: string): string {
  return `${siteConfig.frontendUrl}/community/${id}`;
}

/** True when `username` is the site owner (the only account allowed to publish). */
export function isOwner(username?: string | null): boolean {
  return !!username && username.toLowerCase() === siteConfig.ownerAccount;
}
