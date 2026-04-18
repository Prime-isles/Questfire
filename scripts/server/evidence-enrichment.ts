import { URL } from 'node:url';
import { scriptEnv } from '../lib/env.js';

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

interface JsonRpcResponse<T> {
  result?: T;
  error?: {
    code: number;
    message: string;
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

function parseTransactionHash(payload: Record<string, unknown>) {
  const direct = typeof payload.transactionHash === 'string' ? payload.transactionHash : '';
  const snakeCase = typeof payload.transaction_hash === 'string' ? payload.transaction_hash : '';
  return (direct || snakeCase || '').trim();
}

function parseChainId(payload: Record<string, unknown>) {
  const direct = typeof payload.chainId === 'number' ? payload.chainId : null;
  const snakeCase = typeof payload.chain_id === 'number' ? payload.chain_id : null;
  return direct ?? snakeCase ?? scriptEnv.arc.chainId;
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

async function fetchArcRpc<T>(method: string, params: unknown[]) {
  const response = await fetch(scriptEnv.arc.rpcUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method,
      params,
    }),
  });

  if (!response.ok) {
    throw new Error(`Arc RPC returned ${response.status}.`);
  }

  const body = await response.json() as JsonRpcResponse<T>;
  if (body.error) {
    throw new Error(body.error.message);
  }

  return body.result ?? null;
}

async function enrichArcTransactionPayload(payload: Record<string, unknown>, transactionHash: string, chainId: number) {
  if (chainId !== scriptEnv.arc.chainId) {
    return mergeVerificationContext(payload, {
      kind: 'arc_rpc_transaction',
      status: 'skipped',
      reason: `Chain ${chainId} is not configured for Arc RPC enrichment.`,
      transaction_hash: transactionHash,
      chain_id: chainId,
    });
  }

  try {
    const [transaction, receipt] = await Promise.all([
      fetchArcRpc<Record<string, unknown>>('eth_getTransactionByHash', [transactionHash]),
      fetchArcRpc<Record<string, unknown>>('eth_getTransactionReceipt', [transactionHash]),
    ]);

    if (!transaction) {
      return mergeVerificationContext(payload, {
        kind: 'arc_rpc_transaction',
        status: 'not_found',
        transaction_hash: transactionHash,
        chain_id: chainId,
      });
    }

    const blockNumber = typeof transaction.blockNumber === 'string'
      ? transaction.blockNumber
      : typeof receipt?.blockNumber === 'string'
        ? receipt.blockNumber
        : '';
    const block = blockNumber
      ? await fetchArcRpc<Record<string, unknown>>('eth_getBlockByNumber', [blockNumber, false]).catch(() => null)
      : null;

    return mergeVerificationContext(payload, {
      kind: 'arc_rpc_transaction',
      status: 'ok',
      chain_id: chainId,
      transaction_hash: transactionHash,
      transaction: {
        hash: transaction.hash ?? transactionHash,
        from: transaction.from ?? '',
        to: transaction.to ?? '',
        value: transaction.value ?? '0x0',
        nonce: transaction.nonce ?? '0x0',
        input_prefix: typeof transaction.input === 'string'
          ? transaction.input.slice(0, 138)
          : '',
        block_number: blockNumber,
      },
      receipt: receipt
        ? {
            status: receipt.status ?? '',
            block_number: receipt.blockNumber ?? '',
            gas_used: receipt.gasUsed ?? '',
            contract_address: receipt.contractAddress ?? '',
            logs_count: Array.isArray(receipt.logs) ? receipt.logs.length : 0,
          }
        : null,
      block: block
        ? {
            number: block.number ?? blockNumber,
            timestamp: block.timestamp ?? '',
          }
        : null,
    });
  } catch (error) {
    return mergeVerificationContext(payload, {
      kind: 'arc_rpc_transaction',
      status: 'error',
      chain_id: chainId,
      transaction_hash: transactionHash,
      reason: error instanceof Error ? error.message : 'Arc RPC lookup failed.',
    });
  }
}

export async function enrichSubmissionPayloadForVerification(submissionPayloadJson: string) {
  const payload = JSON.parse(submissionPayloadJson) as Record<string, unknown>;
  const url = typeof payload.url === 'string' ? payload.url : '';
  const parsed = parseUrl(url);
  const transactionHash = parseTransactionHash(payload);
  const chainId = parseChainId(payload);

  let enriched = payload;

  if (parsed && X_HOSTS.has(parsed.hostname.toLowerCase())) {
    enriched = await enrichXUrlPayload(enriched, url);
  }

  if (transactionHash) {
    enriched = await enrichArcTransactionPayload(enriched, transactionHash, chainId);
  }

  return JSON.stringify(enriched);
}
