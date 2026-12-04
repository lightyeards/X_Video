function parseJsonEnv(envKey, defaults) {
  const raw = process.env[envKey];
  if (!raw) return { ...defaults };
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { ...defaults, ...parsed };
    }
  } catch (err) {
    console.warn(`[xApiConfig] Invalid JSON in ${envKey}, using defaults:`, err.message);
  }
  return { ...defaults };
}

export const API_ROOT = process.env.X_API_ROOT || 'https://x.com/i/api';

export const BEARER_TOKEN =
  process.env.X_BEARER_TOKEN ||
  'AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA';

export const GRAPHQL_ENDPOINTS = {
  USER_BY_SCREEN_NAME:
    process.env.X_GRAPHQL_USER_ENDPOINT || '/graphql/ck5KkZ8t5cOmoLssopN99Q/UserByScreenName',
  LIKES: process.env.X_GRAPHQL_LIKES_ENDPOINT || '/graphql/TGEKkJG_meudeaFcqaxM-Q/Likes',
};

const DEFAULT_FEATURES = {
  hidden_profile_subscriptions_enabled: true,
  payments_enabled: false,
  rweb_xchat_enabled: false,
  profile_label_improvements_pcf_label_in_post_enabled: true,
  rweb_tipjar_consumption_enabled: true,
  verified_phone_label_enabled: false,
  highlights_tweets_tab_ui_enabled: true,
  responsive_web_twitter_article_notes_tab_enabled: true,
  subscriptions_feature_can_gift_premium: true,
  creator_subscriptions_tweet_preview_api_enabled: true,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  responsive_web_graphql_timeline_navigation_enabled: true,
};

const DEFAULT_FEATURES_PAGINATION = {
  rweb_video_screen_enabled: false,
  payments_enabled: false,
  rweb_xchat_enabled: false,
  profile_label_improvements_pcf_label_in_post_enabled: true,
  rweb_tipjar_consumption_enabled: true,
  verified_phone_label_enabled: false,
  creator_subscriptions_tweet_preview_api_enabled: true,
  responsive_web_graphql_timeline_navigation_enabled: true,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  premium_content_api_read_enabled: false,
  communities_web_enable_tweet_community_results_fetch: true,
  c9s_tweet_anatomy_moderator_badge_enabled: true,
  responsive_web_grok_analyze_button_fetch_trends_enabled: false,
  responsive_web_grok_analyze_post_followups_enabled: true,
  responsive_web_jetfuel_frame: true,
  responsive_web_grok_share_attachment_enabled: true,
  articles_preview_enabled: true,
  responsive_web_edit_tweet_api_enabled: true,
  graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
  view_counts_everywhere_api_enabled: true,
  longform_notetweets_consumption_enabled: true,
  responsive_web_twitter_article_tweet_consumption_enabled: true,
  tweet_awards_web_tipping_enabled: false,
  responsive_web_grok_show_grok_translated_post: false,
  responsive_web_grok_analysis_button_from_backend: true,
  creator_subscriptions_quote_tweet_preview_enabled: false,
  freedom_of_speech_not_reach_fetch_enabled: true,
  standardized_nudges_misinfo: true,
  tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
  longform_notetweets_rich_text_read_enabled: true,
  longform_notetweets_inline_media_enabled: true,
  responsive_web_grok_image_annotation_enabled: true,
  responsive_web_grok_imagine_annotation_enabled: true,
  responsive_web_grok_community_note_auto_translation_is_enabled: false,
  responsive_web_enhance_cards_enabled: false,
};

const DEFAULT_PARAMS = {
  include_profile_interstitial_type: '1',
  include_blocking: '1',
  include_blocked_by: '1',
  include_followed_by: '1',
  include_want_retweets: '1',
  include_mute_edge: '1',
  include_can_dm: '1',
  include_can_media_tag: '1',
  include_ext_is_blue_verified: '1',
  include_ext_verified_type: '1',
  include_ext_profile_image_shape: '1',
  skip_status: '1',
  cards_platform: 'Web-12',
  include_cards: '1',
  include_ext_alt_text: 'true',
  include_ext_limited_action_results: 'true',
  include_quote_count: 'true',
  include_reply_count: '1',
  tweet_mode: 'extended',
  include_ext_views: 'true',
  include_entities: 'true',
  include_user_entities: 'true',
  include_ext_media_color: 'true',
  include_ext_media_availability: 'true',
  include_ext_sensitive_media_warning: 'true',
  include_ext_trusted_friends_metadata: 'true',
  send_error_codes: 'true',
  simple_quoted_tweet: 'true',
  ext: 'mediaStats,highlightedLabel,parodyCommentaryFanLabel,voiceInfo,birdwatchPivot,superFollowMetadata,unmentionInfo,editControl,article',
};

export const FEATURES = parseJsonEnv('X_API_FEATURES', DEFAULT_FEATURES);
export const FEATURES_PAGINATION = parseJsonEnv('X_API_FEATURES_PAGINATION', DEFAULT_FEATURES_PAGINATION);
export const PARAMS = parseJsonEnv('X_API_PARAMS', DEFAULT_PARAMS);
