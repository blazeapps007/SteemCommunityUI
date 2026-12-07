export interface User {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  bio: string;
  followers: number;
  following: number;
  postCount: number;
  joinedDate: string;
  reputation: number;
  steemPower: number;
  steemBalance: number;
  sbdBalance: number;
  communityTitle?: string;
  communityRole?: string;
  // Steem blockchain balance fields
  balance?: string;
  savingsBalance?: string;
  sbdBalanceStr?: string;
  savingsSbdBalance?: string;
  vestingShares?: string;
  delegatedVestingShares?: string;
  receivedVestingShares?: string;
  rewardVestingBalance?: string;
  rewardVestingSteem?: string;
  vestingBalance?: string;
}

export interface Post {
  id: string;
  title: string;
  body: string;
  excerpt: string;
  coverImage: string;
  author: User;
  tags: string[];
  createdAt: string;
  readingTime: number;
  votes: number;
  userVote: number; // -1, 0, 1
  commentCount: number;
  bookmarked: boolean;
  pending?: boolean;
  payout: number;
  /** Post type detected from json_metadata app field */
  postType?: 'post' | 'poll' | 'forum';
  /** Poll options (when postType === 'poll') */
  pollOptions?: { label: string; votes: number }[];
  pollTotalVotes?: number;
  /** Set when this blog entry is a resteem: the account that resteemed it */
  rebloggedBy?: string;
  /** The chain's comment id (condenser_api.get_content `id`); bridge results don't carry it */
  postId?: number;
  /** 0 for a top-level post; n for a comment n levels below its root post */
  depth?: number;
  /** When it was last edited (ISO, UTC); the same as createdAt if never */
  updatedAt?: string;
  /** For comments: who they reply to */
  parentAuthor?: string;
  /** For comments: the thread's root post */
  root?: { author: string; permlink: string };
  /** True for the owner's own top-level posts with a known chain id: they get the short /p/<postId> URL */
  shortLink?: boolean;
  /** Community the post was published in (hive-123456), if any */
  community?: string;
  communityTitle?: string;
}

export interface Comment {
  id: string;
  postId: string;
  author: User;
  body: string;
  createdAt: string;
  votes: number;
  userVote: number;
  replies: Comment[];
  pending?: boolean;
  payout: number;
  /** True when deeper replies exist but weren't fetched due to depth limit */
  hasMoreReplies?: boolean;
}

export interface Tag {
  name: string;
  postCount: number;
  trending: boolean;
}

export interface Notification {
  id: string;
  type: 'vote' | 'mention' | 'reply' | 'follow' | 'resteem';
  actor: User;
  postId?: string;
  postTitle?: string;
  message: string;
  createdAt: string;
  read: boolean;
}

export interface ApiService {
  getPosts(tag?: string, sort?: string): Promise<Post[]>;
  getPostById(id: string): Promise<Post>;
  createPost(post: Partial<Post>): Promise<Post>;
  votePost(postId: string, weight: number): Promise<void>;
  getComments(postId: string): Promise<Comment[]>;
  addComment(postId: string, body: string, parentId?: string): Promise<Comment>;
  getUser(username: string): Promise<User>;
  getUserPosts(username: string): Promise<Post[]>;
  getTags(): Promise<Tag[]>;
  getNotifications(username?: string): Promise<Notification[]>;
  toggleBookmark(postId: string): Promise<void>;
  followUser(username: string): Promise<void>;
}
