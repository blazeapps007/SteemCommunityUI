import { steemRpc } from './steem.rpc';
import { broadcastCommentWithKey, broadcastCommentWithKeychain, getStoredPostingKey } from './steem.broadcast';
import { toEditable, type CommentFields, type EditableContent, type RawContent } from '@/lib/postEdit';

/** A post or comment as currently stored on chain (condenser_api.get_content), ready to edit */
export async function fetchEditable(author: string, permlink: string): Promise<EditableContent> {
  const raw = await steemRpc<RawContent>('condenser_api.get_content', [author, permlink]);
  if (!raw?.author) throw new Error('Post not found');
  return toEditable(raw);
}

/**
 * Broadcasts an edit (a `comment` op for an existing author/permlink, built with buildEdit), signed with
 * the signed-in user's posting key or Keychain. No comment_options: beneficiaries can't change.
 */
export async function broadcastEdit(
  user: { username: string; loginMethod: 'keychain' | 'posting_key' },
  fields: CommentFields,
): Promise<void> {
  if (user.username !== fields.author) throw new Error('You can only edit your own posts and comments.');
  if (user.loginMethod === 'keychain') {
    if (!window.steem_keychain) throw new Error('Steem Keychain not found.');
    await broadcastCommentWithKeychain(fields);
  } else {
    const wif = getStoredPostingKey();
    if (!wif) throw new Error('Posting key not found. Please log in again.');
    await broadcastCommentWithKey({ ...fields, wif });
  }
}
