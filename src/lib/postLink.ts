import type { Post } from '@/services/api.interface';
import { shortPath } from '@/lib/postText';

/**
 * In-app URL for a post: /p/<postId> for the owner's own posts (the canonical URL), else
 * /post/author/permlink.
 */
export function postPath(post: Pick<Post, 'id' | 'postId' | 'shortLink'>): string {
  return post.shortLink && post.postId ? shortPath(post.postId) : `/post/${post.id}`;
}
