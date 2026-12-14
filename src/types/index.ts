export type UserRole = 'owner' | 'moderator' | 'user';
export type UserStatus = 'active' | 'muted' | 'banned';

export interface ProfileLink {
  label: string;
  url: string;
}

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  banner_url: string;
  banner_color: number | string | null;
  bio: string;
  links: ProfileLink[];
  birthday: string | null;
  interests: string[];
  is_verified: boolean;
  show_owner_badge: boolean;
  role: UserRole;
  status: UserStatus;
  muted_until: string | null;
  onboarding_completed: boolean;
  created_at: string;
  updated_at?: string;
  followers_count?: number;
  following_count?: number;
  is_following?: boolean;
  is_mutual_follow?: boolean;
  last_active_at?: string | null;
}

export interface PostImage {
  id: string;
  post_id: string;
  image_url: string;
  storage_path?: string | null;
  position: number;
}

export interface Post {
  id: string;
  author_id: string;
  content: string;
  hashtags: string[];
  is_sensitive: boolean;
  created_at: string;
  author: Profile;
  images: PostImage[];
  likes_count: number;
  reposts_count: number;
  comments_count: number;
  is_liked: boolean;
  is_reposted: boolean;
  is_bookmarked: boolean;
}

export interface FeedItem {
  feed_key: string;
  post: Post;
  reposted_by?: Profile | null;
  activity_at: string;
}

export interface CommentReaction {
  id: string;
  post_id: string;
  comment_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface CommentItem {
  id: string;
  post_id: string;
  author_id: string;
  parent_id: string | null;
  content: string;
  sticker_id?: string | null;
  sticker_url?: string | null;
  created_at: string;
  author: Profile;
  reactions?: CommentReaction[];
  replies?: CommentItem[];
}

export interface StoryItem {
  id: string;
  author_id: string;
  image_url: string;
  storage_path?: string | null;
  caption: string;
  created_at: string;
  expires_at: string;
  is_viewed?: boolean;
  likes_count?: number;
  is_liked?: boolean;
}

export interface StoryViewerItem {
  viewer: Profile;
  viewed_at: string;
}

export interface StoryViewersResult {
  totalCount: number;
  filteredByFollows: boolean;
  viewers: StoryViewerItem[];
}

export interface StoryGroup {
  author: Profile;
  stories: StoryItem[];
  has_unviewed?: boolean;
}

export interface ConversationItem {
  id: string;
  other_user: Profile;
  last_message_at: string;
  last_message?: MessageItem | null;
  unread_count: number;
}

export interface MessageItem {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  sticker_id?: string | null;
  sticker_url?: string | null;
  reply_to_id?: string | null;
  edited_at?: string | null;
  is_read: boolean;
  created_at: string;
}

export interface MessageReaction {
  id: string;
  conversation_id: string;
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface StickerItem {
  id: string;
  pack_id: string;
  image_url: string;
  storage_path?: string | null;
  is_animated: boolean;
  sort_order: number;
  created_at: string;
}

export interface StickerPack {
  id: string;
  name: string;
  slug?: string | null;
  cover_url: string | null;
  cover_storage_path?: string | null;
  created_by?: string | null;
  is_builtin: boolean;
  is_published: boolean;
  is_added?: boolean;
  created_at: string;
  updated_at?: string;
  stickers: StickerItem[];
}

export interface StickerSelection {
  id: string;
  url: string;
  packId: string;
  isAnimated?: boolean;
}

export type NotificationType =
  | 'like'
  | 'repost'
  | 'comment'
  | 'follow'
  | 'message';

export interface NotificationItem {
  id: string;
  recipient_id: string;
  actor_id: string;
  type: NotificationType;
  post_id?: string | null;
  comment_id?: string | null;
  message_preview?: string | null;
  is_read: boolean;
  created_at: string;
  actor?: Profile | null;
  post?: Post | null;
}

export interface TrendingTag {
  tag: string;
  post_count: number;
}

export type ThemeCategory = 'builtin' | 'community' | 'local';
export type ThemeBaseMode = 'light' | 'dark' | 'system';

export interface CommunityTheme {
  id: string;
  name: string;
  description: string;
  author_name: string;
  base_mode: ThemeBaseMode;
  accent_color: string;
  css_url: string;
  storage_path: string;
  created_by: string | null;
  created_at: string;
  updated_at?: string;
}

export interface LocalCssTheme {
  id: string;
  name: string;
  description: string;
  author_name: string;
  base_mode: ThemeBaseMode;
  accent_color: string;
  css: string;
  created_at: string;
}

