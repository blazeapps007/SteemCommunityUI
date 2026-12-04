import type { Post } from '@/services/api.interface';

/** In-app URL for a post: the short /p/<postId> for posts on the owner's blog, else /post/author/permlink */
export function postPath(post: Pick<Post, 'id' | 'postId' | 'shortLink'>): string {
  return post.shortLink && post.postId ? `/p/${post.postId}` : `/post/${post.id}`;
}
