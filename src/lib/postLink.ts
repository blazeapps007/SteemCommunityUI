import type { Post } from '@/services/api.interface';
import { shortPath } from '@/lib/postText';

/**
 * In-app URL for a post: /p/<postId>/<slug> for posts on the owner's blog (the canonical URL; /p/<postId>
 * alone also works), else /post/author/permlink.
 */
export function postPath(post: Pick<Post, 'id' | 'postId' | 'shortLink' | 'title'>): string {
  return post.shortLink && post.postId ? shortPath(post.postId, post.title) : `/post/${post.id}`;
}
