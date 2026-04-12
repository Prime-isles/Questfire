import { URL } from 'node:url';

const X_HOSTS = new Set([
  'x.com',
  'www.x.com',
  'twitter.com',
  'www.twitter.com',
  'mobile.twitter.com',
  'mobile.x.com',
]);

interface XPublicMetrics {
  impression_count?: number;
  like_count?: number;
  reply_count?: number;
  retweet_count?: number;
  quote_count?: number;
  bookmark_count?: number;
}

interface XTweetLookupResponse {
  data?: {
    id: string;
    text?: string;
    author_id?: string;
    created_at?: string;
    public_metrics?: XPublicMetrics;
  };
}

function parseUrl(input?: string) {
  if (!input) {
    return null;
  }

  try {
    return new URL(input);
  } catch {
    return null;
  }
}

export function extractXStatusId(input?: string) {
  const parsed = parseUrl(input);
  if (!parsed || !X_HOSTS.has(parsed.hostname.toLowerCase())) {
    return null;
  }

  const match = parsed.pathname.match(/\/status\/(\d+)/i);
  return match?.[1] ?? null;
}

function buildXCanonicalUrl(input: string, statusId: string) {
  const parsed = parseUrl(input);
  const host = parsed?.hostname.toLowerCase() ?? 'x.com';
  const path = parsed?.pathname ?? '';
  const username = path.split('/').filter(Boolean)[0] ?? 'i';
  return `https://${host}/${username}/status/${statusId}`;
}

function mergeVerificationContext(payload: Record<string, unknown>, resolver: Record<string, unknown>) {
  const current = typeof payload.verification_context === 'object' && payload.verification_context
    ? payload.verification_context as Record<string, unknown>
    : {};
  const currentResolvers = Array.isArray(current.resolvers) ? current.resolvers : [];

  return {
    ...payload,
    verification_context: {
      ...current,
      source: 'questfire-orchestrator',
      resolvers: [...currentResolvers, resolver],
    },
  };
}

async function enrichXUrlPayload(payload: Record<string, unknown>, url: string) {
  const statusId = extractXStatusId(url);
  if (!statusId) {
    return payload;
  }

  const bearerToken = process.env.X_BEARER_TOKEN?.trim();
  if (!bearerToken) {
    return mergeVerificationContext(payload, {
      kind: 'x_api_public_metrics',
      status: 'skipped',
      reason: 'X_BEARER_TOKEN is not configured.',
      tweet_id: statusId,
      canonical_url: buildXCanonicalUrl(url, statusId),
    });
  }

  const response = await fetch(`https://api.x.com/2/tweets/${statusId}?tweet.fields=created_at,author_id,public_metrics`, {
    headers: {
      Authorization: `Bearer ${bearerToken}`,
    },
  });

  if (!response.ok) {
    return mergeVerificationContext(payload, {
      kind: 'x_api_public_metrics',
      status: 'error',
      reason: `X API lookup failed with status ${response.status}.`,
      tweet_id: statusId,
      canonical_url: buildXCanonicalUrl(url, statusId),
    });
  }

  const body = await response.json() as XTweetLookupResponse;
  const tweet = body.data;
  if (!tweet) {
    return mergeVerificationContext(payload, {
      kind: 'x_api_public_metrics',
      status: 'error',
      reason: 'X API lookup did not return tweet data.',
      tweet_id: statusId,
      canonical_url: buildXCanonicalUrl(url, statusId),
    });
  }

  return mergeVerificationContext(payload, {
    kind: 'x_api_public_metrics',
    status: 'ok',
    tweet_id: tweet.id,
    canonical_url: buildXCanonicalUrl(url, tweet.id),
    created_at: tweet.created_at ?? '',
    author_id: tweet.author_id ?? '',
    text_excerpt: tweet.text?.slice(0, 500) ?? '',
    public_metrics: {
      impression_count: tweet.public_metrics?.impression_count ?? null,
      like_count: tweet.public_metrics?.like_count ?? null,
      reply_count: tweet.public_metrics?.reply_count ?? null,
      retweet_count: tweet.public_metrics?.retweet_count ?? null,
      quote_count: tweet.public_metrics?.quote_count ?? null,
      bookmark_count: tweet.public_metrics?.bookmark_count ?? null,
    },
  });
}

export async function enrichSubmissionPayloadForVerification(submissionPayloadJson: string) {
  const payload = JSON.parse(submissionPayloadJson) as Record<string, unknown>;
  const url = typeof payload.url === 'string' ? payload.url : '';
  const parsed = parseUrl(url);

  if (!parsed) {
    return submissionPayloadJson;
  }

  let enriched = payload;

  if (X_HOSTS.has(parsed.hostname.toLowerCase())) {
    enriched = await enrichXUrlPayload(enriched, url);
  }

  return JSON.stringify(enriched);
}
