# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }

from genlayer import *
import json
import re
import hashlib
import typing
from urllib.parse import urlparse, urlunparse, parse_qsl, urlencode


MAX_FETCH_TEXT_CHARS = 12_000
MAX_FETCH_HTML_CHARS = 12_000

X_HOSTS = {
    "x.com",
    "twitter.com",
    "mobile.x.com",
    "mobile.twitter.com",
    "www.x.com",
    "www.twitter.com",
}

YOUTUBE_HOSTS = {
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "youtu.be",
}

TIKTOK_HOSTS = {
    "tiktok.com",
    "www.tiktok.com",
    "m.tiktok.com",
}

INSTAGRAM_HOSTS = {
    "instagram.com",
    "www.instagram.com",
    "instagr.am",
    "www.instagr.am",
}

GITHUB_HOSTS = {
    "github.com",
    "www.github.com",
    "api.github.com",
}

MEDIUM_HOSTS = {
    "medium.com",
    "www.medium.com",
}

SHORTLINK_HOSTS = {
    "t.co",
    "bit.ly",
    "tinyurl.com",
    "shorturl.at",
    "ow.ly",
    "buff.ly",
    "lnkd.in",
    "trib.al",
    "rb.gy",
    "cutt.ly",
    "tiny.one",
    "goo.gl",
}

ALLOWED_QUERY_PARAMS = {
    "v",
    "t",
    "id",
    "post_id",
    "tweet_id",
    "si",
    "list",
    "index",
}


def _clip_text(value: str, limit: int) -> str:
    if not value:
        return ""
    normalized = " ".join(value.split())
    if len(normalized) <= limit:
        return normalized
    return normalized[:limit]


def _ensure_scheme(url: str) -> str:
    value = (url or "").strip()
    if value == "":
        return ""
    if not re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*://", value):
        return "https://" + value
    return value


def _clean_url(url: str) -> str:
    value = _ensure_scheme(url)
    if value == "":
        return ""

    parsed = urlparse(value)
    if parsed.netloc == "":
        return value

    netloc = parsed.netloc.lower()
    if netloc.startswith("www."):
        netloc = netloc[4:]

    kept_query = []
    for key, val in parse_qsl(parsed.query, keep_blank_values=True):
        if key in ALLOWED_QUERY_PARAMS:
            kept_query.append((key, val))

    cleaned = parsed._replace(
        scheme=(parsed.scheme or "https").lower(),
        netloc=netloc,
        fragment="",
        query=urlencode(kept_query),
    )
    return urlunparse(cleaned)


def _host(url: str) -> str:
    parsed = urlparse(_clean_url(url))
    return parsed.netloc.lower()


def _path_parts(url: str) -> list[str]:
    parsed = urlparse(_clean_url(url))
    parts = []
    for part in parsed.path.split("/"):
        part = part.strip()
        if part != "":
            parts.append(part)
    return parts


def _normalize_text(value: str) -> str:
    return " ".join((value or "").strip().split())


def _normalize_handle(value: str) -> str:
    out = (value or "").strip().lower()
    if out.startswith("@"):
        out = out[1:]
    return out


def _empty_hash() -> str:
    return hashlib.sha256("".encode("utf-8")).hexdigest()


def _stable_text_hash(text: str) -> str:
    normalized = _normalize_text((text or "").lower())
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def _metric_bucket_from_number(value: int) -> str:
    if value >= 100_000_000:
        return "100m+"
    if value >= 10_000_000:
        return "10m+"
    if value >= 1_000_000:
        return "1m+"
    if value >= 100_000:
        return "100k+"
    if value >= 10_000:
        return "10k+"
    if value >= 1_000:
        return "1k+"
    if value >= 100:
        return "100+"
    if value >= 10:
        return "10+"
    if value > 0:
        return "1+"
    return "0"


def _bucket_lower_bound(bucket: str) -> int:
    value = (bucket or "").strip().lower()
    mapping = {
        "0": 0,
        "1+": 1,
        "10+": 10,
        "100+": 100,
        "1k+": 1_000,
        "10k+": 10_000,
        "100k+": 100_000,
        "1m+": 1_000_000,
        "10m+": 10_000_000,
        "100m+": 100_000_000,
    }
    return int(mapping.get(value, 0))


def _bucket_upper_bound(bucket: str) -> int:
    value = (bucket or "").strip().lower()
    mapping = {
        "0": 0,
        "1+": 9,
        "10+": 99,
        "100+": 999,
        "1k+": 9_999,
        "10k+": 99_999,
        "100k+": 999_999,
        "1m+": 9_999_999,
        "10m+": 99_999_999,
        "100m+": 10**18,
    }
    return int(mapping.get(value, 0))


def _extract_number_and_suffix(text: str) -> int:
    cleaned = (text or "").strip().lower().replace(",", "")
    match = re.search(r"(\d+(?:\.\d+)?)\s*([kmb])?", cleaned)
    if not match:
        return 0
    number = float(match.group(1))
    suffix = (match.group(2) or "").lower()
    multiplier = 1
    if suffix == "k":
        multiplier = 1_000
    elif suffix == "m":
        multiplier = 1_000_000
    elif suffix == "b":
        multiplier = 1_000_000_000
    return int(number * multiplier)


def _metric_bucket_from_text(text: str) -> str:
    return _metric_bucket_from_number(_extract_number_and_suffix(text))


def _safe_json_loads(raw: str):
    try:
        return json.loads(raw)
    except Exception:
        return {}


def _safe_int(value) -> int:
    try:
        return int(value)
    except Exception:
        return 0


def _string_dict(value) -> dict:
    if isinstance(value, dict):
        return value
    return {}


def _copy_metric_buckets(raw_metrics: dict) -> dict:
    out = {}
    known = [
        "views",
        "impressions",
        "likes",
        "comments",
        "reposts",
        "shares",
        "followers",
        "subscribers",
        "stars",
        "forks",
        "claps",
        "reads",
        "public_repos",
    ]
    for key in known:
        value = raw_metrics.get(key, "")
        if isinstance(value, str) and value.strip() != "":
            out[key] = value.strip()
    return out


def _copy_exact_metrics(raw_metrics: dict) -> dict:
    out = {}
    known = [
        "views",
        "impressions",
        "likes",
        "comments",
        "reposts",
        "shares",
        "followers",
        "subscribers",
        "stars",
        "forks",
        "claps",
        "reads",
        "public_repos",
    ]
    for key in known:
        value = raw_metrics.get(key, None)
        if isinstance(value, (int, float)):
            out[key] = int(value)
        elif isinstance(value, str) and value.strip() != "":
            parsed = _safe_int(value)
            if parsed > 0:
                out[key] = parsed
    return out


def _empty_evidence(identity: dict, adapter: str, reason: str) -> dict:
    return {
        "source_family": identity.get("source_family", "unknown"),
        "adapter": adapter,
        "accessible": False,
        "canonical_url": identity.get("canonical_url", ""),
        "verified_url": identity.get("effective_url", ""),
        "resource_kind": "unknown",
        "resource_id": "",
        "author": "",
        "title": "",
        "content_hash": _empty_hash(),
        "metric_buckets": {},
        "exact_metrics": {},
        "flags": {},
        "summary": "",
        "text_excerpt": "",
        "html_excerpt": "",
        "reason": reason,
    }


def _identity(url: str, verification_context: dict) -> dict:
    submitted_url = _clean_url(url)

    resolved_url = ""
    for key in ["resolved_url", "canonical_url", "final_url", "target_url", "public_url", "url"]:
        value = verification_context.get(key, "")
        if isinstance(value, str) and value.strip() != "":
            resolved_url = _clean_url(value.strip())
            break

    effective_url = resolved_url if resolved_url != "" else submitted_url
    host = _host(effective_url)

    source_family = ""
    override = verification_context.get("source_family", "")
    if isinstance(override, str) and override.strip() != "":
        source_family = override.strip().lower()

    if source_family == "":
        if host in X_HOSTS:
            source_family = "x"
        elif host in YOUTUBE_HOSTS:
            source_family = "youtube"
        elif host in TIKTOK_HOSTS:
            source_family = "tiktok"
        elif host in INSTAGRAM_HOSTS:
            source_family = "instagram"
        elif host in GITHUB_HOSTS:
            source_family = "github"
        elif host in MEDIUM_HOSTS or host.endswith(".medium.com"):
            source_family = "blog"
        elif host in SHORTLINK_HOSTS:
            source_family = "redirector"
        else:
            # Treat unknown domains as campaign/page by default.
            source_family = "campaign"

    return {
        "submitted_url": submitted_url,
        "resolved_url": resolved_url,
        "effective_url": effective_url,
        "canonical_url": effective_url,
        "host": host,
        "source_family": source_family,
    }


def _extract_x_parts(url: str) -> tuple[str, str]:
    if _host(url) not in {
        "x.com",
        "twitter.com",
        "mobile.x.com",
        "mobile.twitter.com",
    }:
        return "", ""

    parts = _path_parts(url)
    if len(parts) < 3:
        return "", ""

    handle = _normalize_handle(parts[0])
    middle = parts[1].lower()
    tweet_id = parts[2].strip()

    if middle not in ["status", "statuses"]:
        return "", ""
    if handle == "" or tweet_id == "":
        return "", ""
    for char in tweet_id:
        if char < "0" or char > "9":
            return "", ""

    return handle, tweet_id


def _extract_youtube_video_id(url: str) -> str:
    parsed = urlparse(_clean_url(url))
    host = parsed.netloc.lower()
    if host == "youtu.be":
        parts = _path_parts(url)
        if len(parts) >= 1:
            return parts[0]
        return ""

    if host in {"youtube.com", "m.youtube.com", "www.youtube.com"}:
        if parsed.path.startswith("/watch"):
            for key, val in parse_qsl(parsed.query, keep_blank_values=True):
                if key == "v" and val.strip() != "":
                    return val.strip()
        parts = _path_parts(url)
        if len(parts) >= 2 and parts[0] in ["shorts", "embed", "live"]:
            return parts[1]

    return ""


def _extract_tiktok_id(url: str) -> str:
    parts = _path_parts(url)
    for i in range(len(parts) - 1):
        if parts[i].lower() == "video":
            candidate = parts[i + 1].strip()
            if candidate != "":
                return candidate
    return ""


def _extract_instagram_id(url: str) -> str:
    parts = _path_parts(url)
    if len(parts) >= 2 and parts[0].lower() in ["p", "reel", "tv"]:
        return parts[1]
    return ""


def _extract_medium_slug(url: str) -> str:
    parts = _path_parts(url)
    if len(parts) == 0:
        return ""
    return parts[-1]


def _extract_github_target(url: str) -> dict:
    host = _host(url)
    if host not in {"github.com", "api.github.com"}:
        return {
            "kind": "",
            "api_url": "",
            "resource_id": "",
            "owner": "",
            "repo": "",
            "number": "",
        }

    parts = _path_parts(url)
    if len(parts) == 0:
        return {
            "kind": "",
            "api_url": "",
            "resource_id": "",
            "owner": "",
            "repo": "",
            "number": "",
        }

    owner = parts[0]

    if len(parts) == 1:
        return {
            "kind": "github_profile",
            "api_url": "https://api.github.com/users/" + owner,
            "resource_id": owner.lower(),
            "owner": owner,
            "repo": "",
            "number": "",
        }

    repo = parts[1]
    if len(parts) == 2:
        return {
            "kind": "github_repo",
            "api_url": "https://api.github.com/repos/" + owner + "/" + repo,
            "resource_id": (owner + "/" + repo).lower(),
            "owner": owner,
            "repo": repo,
            "number": "",
        }

    if len(parts) >= 4 and parts[2].lower() == "issues":
        return {
            "kind": "github_issue",
            "api_url": "https://api.github.com/repos/" + owner + "/" + repo + "/issues/" + parts[3],
            "resource_id": (owner + "/" + repo + "/issues/" + parts[3]).lower(),
            "owner": owner,
            "repo": repo,
            "number": parts[3],
        }

    if len(parts) >= 4 and parts[2].lower() == "pull":
        return {
            "kind": "github_pull",
            "api_url": "https://api.github.com/repos/" + owner + "/" + repo + "/pulls/" + parts[3],
            "resource_id": (owner + "/" + repo + "/pull/" + parts[3]).lower(),
            "owner": owner,
            "repo": repo,
            "number": parts[3],
        }

    return {
        "kind": "github_repo",
        "api_url": "https://api.github.com/repos/" + owner + "/" + repo,
        "resource_id": (owner + "/" + repo).lower(),
        "owner": owner,
        "repo": repo,
        "number": "",
    }


def _context_evidence(identity: dict, verification_context: dict) -> dict:
    evidence_facts = verification_context.get("evidence_facts", {})
    if not isinstance(evidence_facts, dict) or evidence_facts == {}:
        return {}

    metric_buckets = _copy_metric_buckets(_string_dict(evidence_facts.get("metric_buckets", {})))
    exact_metrics = _copy_exact_metrics(_string_dict(evidence_facts.get("exact_metrics", {})))
    flags = _string_dict(evidence_facts.get("flags", {}))

    resource_id = str(evidence_facts.get("resource_id", "")).strip()
    author = str(evidence_facts.get("author", "")).strip()
    title = str(evidence_facts.get("title", "")).strip()
    content_hash = str(evidence_facts.get("content_hash", "")).strip()
    if content_hash == "":
        content_hash = _empty_hash()

    canonical_url = str(evidence_facts.get("canonical_url", "")).strip()
    if canonical_url == "":
        canonical_url = identity.get("canonical_url", "")

    verified_url = str(evidence_facts.get("verified_url", "")).strip()
    if verified_url == "":
        verified_url = identity.get("effective_url", "")

    resource_kind = str(evidence_facts.get("resource_kind", "")).strip()
    if resource_kind == "":
        resource_kind = "unknown"

    return {
        "source_family": identity.get("source_family", "unknown"),
        "adapter": "trusted-context",
        "accessible": bool(evidence_facts.get("accessible", True)),
        "canonical_url": canonical_url,
        "verified_url": verified_url,
        "resource_kind": resource_kind,
        "resource_id": resource_id,
        "author": author,
        "title": title,
        "content_hash": content_hash,
        "metric_buckets": metric_buckets,
        "exact_metrics": exact_metrics,
        "flags": flags,
        "summary": str(evidence_facts.get("summary", "")).strip(),
        "text_excerpt": "",
        "html_excerpt": "",
        "reason": "",
    }


def _fetch_generic_page(url: str) -> dict:
    normalized_url = _clean_url(url)
    errors = []
    text_excerpt = ""
    html_excerpt = ""

    if normalized_url == "":
        return {
            "normalized_url": "",
            "fetched": False,
            "text_excerpt": "",
            "html_excerpt": "",
            "errors": ["No public URL was provided."],
        }

    try:
        response = gl.nondet.web.get(normalized_url)
        body = response.body.decode("utf-8", errors="ignore")
        text_excerpt = _clip_text(body, MAX_FETCH_TEXT_CHARS)
    except Exception as error:
        errors.append("text fetch failed: " + str(error))

    try:
        rendered_html = gl.nondet.web.render(normalized_url, mode="html")
        html_excerpt = _clip_text(rendered_html, MAX_FETCH_HTML_CHARS)
    except Exception as error:
        errors.append("html render failed: " + str(error))

    return {
        "normalized_url": normalized_url,
        "fetched": bool(text_excerpt or html_excerpt),
        "text_excerpt": text_excerpt,
        "html_excerpt": html_excerpt,
        "errors": errors,
    }


def _verify_x(identity: dict, verification_context: dict) -> dict:
    from_context = _context_evidence(identity, verification_context)
    if from_context != {}:
        return from_context

    handle = ""
    tweet_id = ""
    for candidate in [
        identity.get("effective_url", ""),
        identity.get("submitted_url", ""),
        verification_context.get("resolved_url", ""),
        verification_context.get("canonical_url", ""),
    ]:
        if isinstance(candidate, str) and candidate.strip() != "":
            parsed_handle, parsed_tweet_id = _extract_x_parts(candidate)
            if parsed_handle != "" and parsed_tweet_id != "":
                handle = parsed_handle
                tweet_id = parsed_tweet_id
                break

    if handle == "":
        raw_handle = verification_context.get("handle", "")
        if isinstance(raw_handle, str):
            handle = _normalize_handle(raw_handle)
    if tweet_id == "":
        raw_tweet_id = verification_context.get("tweet_id", "")
        if isinstance(raw_tweet_id, str):
            tweet_id = raw_tweet_id.strip()

    api_url = ""
    if handle != "" and tweet_id != "":
        api_url = "https://api.fxtwitter.com/" + handle + "/status/" + tweet_id

    def leader_fn() -> dict:
        if api_url == "":
            return _empty_evidence(identity, "x-api", "could not derive stable X verification endpoint")

        try:
            response = gl.nondet.web.get(api_url)
            payload = json.loads(response.body.decode("utf-8"))
            tweet = _string_dict(payload.get("tweet", {}))
            author = _string_dict(tweet.get("author", {}))

            parsed_id = str(tweet.get("id", "")).strip()
            screen_name = _normalize_handle(str(author.get("screen_name", "")).strip())
            author_name = str(author.get("name", "")).strip()
            text = str(tweet.get("text", "")).strip()
            views = _safe_int(tweet.get("views", 0))

            accessible = int(payload.get("code", 0)) == 200 and parsed_id == tweet_id and screen_name != ""
            if not accessible:
                return _empty_evidence(identity, "x-api", "x adapter could not verify the post")

            canonical_url = "https://x.com/" + screen_name + "/status/" + parsed_id
            bucket = _metric_bucket_from_number(views)

            return {
                "source_family": "x",
                "adapter": "x-api",
                "accessible": True,
                "canonical_url": canonical_url,
                "verified_url": canonical_url,
                "resource_kind": "social_post",
                "resource_id": parsed_id,
                "author": "@" + screen_name,
                "title": author_name,
                "content_hash": _stable_text_hash(text),
                "metric_buckets": {
                    "views": bucket,
                    "impressions": bucket,
                },
                "exact_metrics": {},
                "flags": {},
                "summary": _clip_text(text, 220),
                "text_excerpt": _clip_text(text, 500),
                "html_excerpt": "",
                "reason": "",
            }
        except Exception as error:
            return _empty_evidence(identity, "x-api", "x adapter fetch failed: " + str(error))

    def validator_fn(leaders_res) -> bool:
        if not isinstance(leaders_res, gl.vm.Return):
            return False
        mine = leader_fn()
        leader = leaders_res.calldata
        return (
            leader["adapter"] == mine["adapter"]
            and leader["accessible"] == mine["accessible"]
            and leader["canonical_url"] == mine["canonical_url"]
            and leader["resource_kind"] == mine["resource_kind"]
            and leader["resource_id"] == mine["resource_id"]
            and leader["author"] == mine["author"]
            and leader["content_hash"] == mine["content_hash"]
            and leader["metric_buckets"] == mine["metric_buckets"]
        )

    return gl.vm.run_nondet_unsafe(leader_fn, validator_fn)


def _verify_github(identity: dict, verification_context: dict) -> dict:
    from_context = _context_evidence(identity, verification_context)
    if from_context != {}:
        return from_context

    target = _extract_github_target(identity.get("effective_url", ""))
    api_url = target.get("api_url", "")
    kind = target.get("kind", "")

    def leader_fn() -> dict:
        if api_url == "" or kind == "":
            return _empty_evidence(identity, "github-api", "could not derive GitHub API endpoint")

        try:
            response = gl.nondet.web.get(api_url)
            data = json.loads(response.body.decode("utf-8"))

            if kind == "github_profile":
                login = str(data.get("login", "")).strip().lower()
                if login == "":
                    return _empty_evidence(identity, "github-api", "github profile not accessible")

                bio = str(data.get("bio", "") or "").strip()
                name = str(data.get("name", "") or "").strip()
                followers = _safe_int(data.get("followers", 0))
                public_repos = _safe_int(data.get("public_repos", 0))

                return {
                    "source_family": "github",
                    "adapter": "github-api",
                    "accessible": True,
                    "canonical_url": "https://github.com/" + login,
                    "verified_url": "https://github.com/" + login,
                    "resource_kind": "github_profile",
                    "resource_id": login,
                    "author": "@" + login,
                    "title": name,
                    "content_hash": _stable_text_hash(bio),
                    "metric_buckets": {
                        "followers": _metric_bucket_from_number(followers),
                        "public_repos": _metric_bucket_from_number(public_repos),
                    },
                    "exact_metrics": {},
                    "flags": {},
                    "summary": _clip_text(bio, 220),
                    "text_excerpt": _clip_text(bio, 500),
                    "html_excerpt": "",
                    "reason": "",
                }

            if kind == "github_repo":
                full_name = str(data.get("full_name", "")).strip().lower()
                repo_name = str(data.get("name", "")).strip()
                owner_login = _normalize_handle(str(_string_dict(data.get("owner", {})).get("login", "")).strip())
                description = str(data.get("description", "") or "").strip()
                archived = bool(data.get("archived", False))
                stars = _safe_int(data.get("stargazers_count", 0))
                forks = _safe_int(data.get("forks_count", 0))

                if full_name == "":
                    return _empty_evidence(identity, "github-api", "github repo not accessible")

                return {
                    "source_family": "github",
                    "adapter": "github-api",
                    "accessible": True,
                    "canonical_url": "https://github.com/" + full_name,
                    "verified_url": "https://github.com/" + full_name,
                    "resource_kind": "github_repo",
                    "resource_id": full_name,
                    "author": "@" + owner_login if owner_login != "" else "",
                    "title": repo_name,
                    "content_hash": _stable_text_hash(description),
                    "metric_buckets": {
                        "stars": _metric_bucket_from_number(stars),
                        "forks": _metric_bucket_from_number(forks),
                    },
                    "exact_metrics": {},
                    "flags": {
                        "archived": archived,
                    },
                    "summary": _clip_text(description, 220),
                    "text_excerpt": _clip_text(description, 500),
                    "html_excerpt": "",
                    "reason": "",
                }

            if kind == "github_issue":
                issue_id = str(data.get("number", "")).strip()
                title = str(data.get("title", "")).strip()
                body = str(data.get("body", "") or "").strip()
                state = str(data.get("state", "")).strip().lower()
                user_login = _normalize_handle(str(_string_dict(data.get("user", {})).get("login", "")).strip())

                if issue_id == "":
                    return _empty_evidence(identity, "github-api", "github issue not accessible")

                canonical = "https://github.com/" + target["owner"] + "/" + target["repo"] + "/issues/" + issue_id
                return {
                    "source_family": "github",
                    "adapter": "github-api",
                    "accessible": True,
                    "canonical_url": canonical,
                    "verified_url": canonical,
                    "resource_kind": "github_issue",
                    "resource_id": target["resource_id"],
                    "author": "@" + user_login if user_login != "" else "",
                    "title": title,
                    "content_hash": _stable_text_hash(body),
                    "metric_buckets": {},
                    "exact_metrics": {},
                    "flags": {
                        "state_open": state == "open",
                        "state_closed": state == "closed",
                    },
                    "summary": _clip_text(body if body != "" else title, 220),
                    "text_excerpt": _clip_text(body, 500),
                    "html_excerpt": "",
                    "reason": "",
                }

            if kind == "github_pull":
                pr_id = str(data.get("number", "")).strip()
                title = str(data.get("title", "")).strip()
                body = str(data.get("body", "") or "").strip()
                state = str(data.get("state", "")).strip().lower()
                merged = bool(data.get("merged", False))
                user_login = _normalize_handle(str(_string_dict(data.get("user", {})).get("login", "")).strip())

                if pr_id == "":
                    return _empty_evidence(identity, "github-api", "github pull request not accessible")

                canonical = "https://github.com/" + target["owner"] + "/" + target["repo"] + "/pull/" + pr_id
                return {
                    "source_family": "github",
                    "adapter": "github-api",
                    "accessible": True,
                    "canonical_url": canonical,
                    "verified_url": canonical,
                    "resource_kind": "github_pull",
                    "resource_id": target["resource_id"],
                    "author": "@" + user_login if user_login != "" else "",
                    "title": title,
                    "content_hash": _stable_text_hash(body),
                    "metric_buckets": {},
                    "exact_metrics": {},
                    "flags": {
                        "state_open": state == "open",
                        "state_closed": state == "closed",
                        "merged": merged,
                    },
                    "summary": _clip_text(body if body != "" else title, 220),
                    "text_excerpt": _clip_text(body, 500),
                    "html_excerpt": "",
                    "reason": "",
                }

            return _empty_evidence(identity, "github-api", "unsupported GitHub resource kind")
        except Exception as error:
            return _empty_evidence(identity, "github-api", "github adapter fetch failed: " + str(error))

    def validator_fn(leaders_res) -> bool:
        if not isinstance(leaders_res, gl.vm.Return):
            return False
        mine = leader_fn()
        leader = leaders_res.calldata
        return (
            leader["adapter"] == mine["adapter"]
            and leader["accessible"] == mine["accessible"]
            and leader["canonical_url"] == mine["canonical_url"]
            and leader["resource_kind"] == mine["resource_kind"]
            and leader["resource_id"] == mine["resource_id"]
            and leader["author"] == mine["author"]
            and leader["title"] == mine["title"]
            and leader["content_hash"] == mine["content_hash"]
            and leader["metric_buckets"] == mine["metric_buckets"]
            and leader["flags"] == mine["flags"]
        )

    return gl.vm.run_nondet_unsafe(leader_fn, validator_fn)


def _render_extract(identity: dict, verification_context: dict) -> dict:
    from_context = _context_evidence(identity, verification_context)
    if from_context != {}:
        return from_context

    url = identity.get("effective_url", "")
    source_family = identity.get("source_family", "unknown")

    suggested_resource_id = ""
    if source_family == "youtube":
        suggested_resource_id = _extract_youtube_video_id(url)
    elif source_family == "tiktok":
        suggested_resource_id = _extract_tiktok_id(url)
    elif source_family == "instagram":
        suggested_resource_id = _extract_instagram_id(url)
    elif source_family == "blog":
        suggested_resource_id = _extract_medium_slug(url)

    def leader_fn() -> dict:
        fetched = _fetch_generic_page(url)
        if not fetched.get("fetched", False):
            return {
                "source_family": source_family,
                "adapter": "render-extract",
                "accessible": False,
                "canonical_url": fetched.get("normalized_url", url),
                "verified_url": fetched.get("normalized_url", url),
                "resource_kind": "unknown",
                "resource_id": suggested_resource_id,
                "author": "",
                "title": "",
                "content_hash": _empty_hash(),
                "metric_buckets": {},
                "exact_metrics": {},
                "flags": {},
                "summary": "",
                "text_excerpt": "",
                "html_excerpt": "",
                "reason": "; ".join(fetched.get("errors", [])),
            }

        html_excerpt = str(fetched.get("html_excerpt", ""))
        text_excerpt = str(fetched.get("text_excerpt", ""))

        prompt = f"""
You are extracting stable evidence facts from a public web resource for a GenLayer contract.

Source family: {source_family}
Effective URL: {url}
Suggested resource id: {suggested_resource_id}

HTML excerpt:
{html_excerpt}

Text excerpt:
{text_excerpt}

Return JSON with this exact schema:
{{
  "accessible": true | false,
  "canonical_url": "best canonical public URL or empty string",
  "resource_kind": "video|post|article|landing_page|profile|unknown",
  "resource_id": "stable public id if visible, otherwise empty string",
  "author": "normalized author/uploader/account/blog name if visible, otherwise empty string",
  "title": "stable visible title/headline/caption if visible, otherwise empty string",
  "content_signature": "short normalized visible text fragment used only for hashing, otherwise empty string",
  "metric_buckets": {{
    "views": "0|1+|10+|100+|1k+|10k+|100k+|1m+|10m+|100m+ or empty",
    "impressions": "0|1+|10+|100+|1k+|10k+|100k+|1m+|10m+|100m+ or empty",
    "likes": "0|1+|10+|100+|1k+|10k+|100k+|1m+|10m+|100m+ or empty",
    "comments": "0|1+|10+|100+|1k+|10k+|100k+|1m+|10m+|100m+ or empty",
    "reposts": "0|1+|10+|100+|1k+|10k+|100k+|1m+|10m+|100m+ or empty",
    "shares": "0|1+|10+|100+|1k+|10k+|100k+|1m+|10m+|100m+ or empty",
    "followers": "0|1+|10+|100+|1k+|10k+|100k+|1m+|10m+|100m+ or empty",
    "subscribers": "0|1+|10+|100+|1k+|10k+|100k+|1m+|10m+|100m+ or empty",
    "stars": "0|1+|10+|100+|1k+|10k+|100k+|1m+|10m+|100m+ or empty",
    "forks": "0|1+|10+|100+|1k+|10k+|100k+|1m+|10m+|100m+ or empty",
    "claps": "0|1+|10+|100+|1k+|10k+|100k+|1m+|10m+|100m+ or empty",
    "reads": "0|1+|10+|100+|1k+|10k+|100k+|1m+|10m+|100m+ or empty"
  }},
  "flags": {{
    "cta_present": true | false,
    "brand_match": true | false
  }},
  "summary": "one-line summary",
  "reason": "short note"
}}

Rules:
- Extract only what is visibly supported by the provided page excerpts.
- Prefer stable identifiers over unstable counters.
- For metrics, return bucketed values, not exact values.
- If a metric is not clearly visible, return an empty string for that metric.
- For campaign/landing pages, set cta_present true only if a visible call-to-action is clearly present.
- For unknown values, use empty strings or false.
"""
        extracted = gl.nondet.exec_prompt(prompt, response_format="json")

        metric_buckets = _copy_metric_buckets(_string_dict(extracted.get("metric_buckets", {})))
        flags = _string_dict(extracted.get("flags", {}))

        canonical_url = str(extracted.get("canonical_url", "")).strip()
        if canonical_url == "":
            canonical_url = fetched.get("normalized_url", url)

        content_signature = str(extracted.get("content_signature", "")).strip()

        return {
            "source_family": source_family,
            "adapter": "render-extract",
            "accessible": bool(extracted.get("accessible", False)),
            "canonical_url": canonical_url,
            "verified_url": canonical_url,
            "resource_kind": str(extracted.get("resource_kind", "unknown")).strip() or "unknown",
            "resource_id": str(extracted.get("resource_id", "")).strip() or suggested_resource_id,
            "author": str(extracted.get("author", "")).strip(),
            "title": str(extracted.get("title", "")).strip(),
            "content_hash": _stable_text_hash(content_signature),
            "metric_buckets": metric_buckets,
            "exact_metrics": {},
            "flags": flags,
            "summary": str(extracted.get("summary", "")).strip(),
            "text_excerpt": text_excerpt,
            "html_excerpt": html_excerpt,
            "reason": str(extracted.get("reason", "")).strip(),
        }

    def validator_fn(leaders_res) -> bool:
        if not isinstance(leaders_res, gl.vm.Return):
            return False

        leader = leaders_res.calldata
        mine = leader_fn()

        return (
            leader["adapter"] == mine["adapter"]
            and leader["accessible"] == mine["accessible"]
            and leader["canonical_url"] == mine["canonical_url"]
            and leader["resource_kind"] == mine["resource_kind"]
            and leader["resource_id"] == mine["resource_id"]
            and leader["author"] == mine["author"]
            and leader["title"] == mine["title"]
            and leader["content_hash"] == mine["content_hash"]
            and leader["metric_buckets"] == mine["metric_buckets"]
            and leader["flags"] == mine["flags"]
        )

    return gl.vm.run_nondet_unsafe(leader_fn, validator_fn)


def _select_adapter(identity: dict, verification_context: dict) -> str:
    if isinstance(verification_context.get("evidence_facts", {}), dict) and verification_context.get("evidence_facts", {}) != {}:
        return "trusted-context"

    source_family = identity.get("source_family", "unknown")

    if source_family == "x":
        return "x-api"
    if source_family == "github":
        return "github-api"
    if source_family in ["youtube", "tiktok", "instagram", "blog", "campaign", "redirector"]:
        return "render-extract"

    return "render-extract"


def _resolve_metric_requirement(quest_spec: dict) -> dict:
    texts = []

    objective = quest_spec.get("objective", "")
    if isinstance(objective, str):
        texts.append(objective)

    for key in ["acceptance_criteria", "verification_guidance"]:
        value = quest_spec.get(key, [])
        if isinstance(value, list):
            for item in value:
                if isinstance(item, str):
                    texts.append(item)

    blob = " ".join(texts).lower()

    metric_patterns = [
        ("impressions", r"(\d+(?:\.\d+)?)\s*([kmb])?\s*\+?\s*(?:impression|impressions)\b"),
        ("views", r"(\d+(?:\.\d+)?)\s*([kmb])?\s*\+?\s*(?:view|views)\b"),
        ("likes", r"(\d+(?:\.\d+)?)\s*([kmb])?\s*\+?\s*(?:like|likes)\b"),
        ("comments", r"(\d+(?:\.\d+)?)\s*([kmb])?\s*\+?\s*(?:comment|comments)\b"),
        ("reposts", r"(\d+(?:\.\d+)?)\s*([kmb])?\s*\+?\s*(?:repost|reposts|retweet|retweets)\b"),
        ("shares", r"(\d+(?:\.\d+)?)\s*([kmb])?\s*\+?\s*(?:share|shares)\b"),
        ("followers", r"(\d+(?:\.\d+)?)\s*([kmb])?\s*\+?\s*(?:follower|followers)\b"),
        ("subscribers", r"(\d+(?:\.\d+)?)\s*([kmb])?\s*\+?\s*(?:subscriber|subscribers)\b"),
        ("stars", r"(\d+(?:\.\d+)?)\s*([kmb])?\s*\+?\s*(?:star|stars)\b"),
        ("forks", r"(\d+(?:\.\d+)?)\s*([kmb])?\s*\+?\s*(?:fork|forks)\b"),
        ("claps", r"(\d+(?:\.\d+)?)\s*([kmb])?\s*\+?\s*(?:clap|claps)\b"),
        ("reads", r"(\d+(?:\.\d+)?)\s*([kmb])?\s*\+?\s*(?:read|reads)\b"),
        ("public_repos", r"(\d+(?:\.\d+)?)\s*([kmb])?\s*\+?\s*(?:repo|repos|repository|repositories)\b"),
    ]

    best_metric = ""
    best_value = 0

    for metric, pattern in metric_patterns:
        for match in re.finditer(pattern, blob):
            number = float(match.group(1))
            suffix = (match.group(2) or "").lower()

            multiplier = 1
            if suffix == "k":
                multiplier = 1_000
            elif suffix == "m":
                multiplier = 1_000_000
            elif suffix == "b":
                multiplier = 1_000_000_000

            value = int(number * multiplier)
            if value > best_value:
                best_metric = metric
                best_value = value

    return {
        "metric": best_metric,
        "minimum": best_value,
    }


def _evaluate_metric_requirement(requirement: dict, evidence: dict) -> dict:
    metric = str(requirement.get("metric", "")).strip()
    minimum = _safe_int(requirement.get("minimum", 0))

    if metric == "" or minimum <= 0:
        return {
            "has_requirement": False,
            "decidable": False,
            "approved": False,
            "reason": "",
        }

    exact_metrics = _string_dict(evidence.get("exact_metrics", {}))
    metric_buckets = _string_dict(evidence.get("metric_buckets", {}))

    exact_value = None
    if metric in exact_metrics:
        exact_value = _safe_int(exact_metrics.get(metric, 0))

    if exact_value is not None and exact_value >= 0:
        if exact_value >= minimum:
            return {
                "has_requirement": True,
                "decidable": True,
                "approved": True,
                "reason": "verified exact " + metric + " meets threshold",
            }
        return {
            "has_requirement": True,
            "decidable": True,
            "approved": False,
            "reason": "verified exact " + metric + " is below threshold",
        }

    bucket = str(metric_buckets.get(metric, "")).strip()
    if bucket == "":
        return {
            "has_requirement": True,
            "decidable": False,
            "approved": False,
            "reason": "metric bucket not available",
        }

    lower = _bucket_lower_bound(bucket)
    upper = _bucket_upper_bound(bucket)

    if lower >= minimum:
        return {
            "has_requirement": True,
            "decidable": True,
            "approved": True,
            "reason": "verified " + metric + " bucket meets threshold",
        }

    if upper < minimum:
        return {
            "has_requirement": True,
            "decidable": True,
            "approved": False,
            "reason": "verified " + metric + " bucket is below threshold",
        }

    return {
        "has_requirement": True,
        "decidable": False,
        "approved": False,
        "reason": "metric bucket is too coarse to prove the threshold",
    }


class QuestArenaVerifier(gl.Contract):
    quests: TreeMap[str, str]
    submission_results: TreeMap[str, str]

    def __init__(self):
        self.quests = TreeMap()
        self.submission_results = TreeMap()

    @gl.public.write
    def register_quest(self, quest_id: str, quest_spec_json: str) -> None:
        self.quests[quest_id] = quest_spec_json

    @gl.public.write
    def verify_submission(
        self,
        submission_id: str,
        quest_id: str,
        participant_address: str,
        submission_payload_json: str,
    ) -> str:
        if quest_id not in self.quests:
            raise gl.vm.UserError("unknown quest")

        quest_spec = _safe_json_loads(self.quests[quest_id])
        submission_payload = _safe_json_loads(submission_payload_json)

        evidence_url = str(submission_payload.get("url", "")).strip()
        evidence_text = str(submission_payload.get("text", "")).strip()
        verification_context = _string_dict(submission_payload.get("verification_context", {}))

        identity = _identity(evidence_url, verification_context)
        adapter = _select_adapter(identity, verification_context)

        if adapter == "trusted-context":
            evidence = _context_evidence(identity, verification_context)
        elif adapter == "x-api":
            evidence = _verify_x(identity, verification_context)
        elif adapter == "github-api":
            evidence = _verify_github(identity, verification_context)
        else:
            evidence = _render_extract(identity, verification_context)

        requirement = _resolve_metric_requirement(quest_spec)
        metric_eval = _evaluate_metric_requirement(requirement, evidence)

        if metric_eval["has_requirement"] and not evidence.get("accessible", False):
            decision = {
                "status": "rejected",
                "confidence": 1.0,
                "reason": "The submitted resource could not be verified through a stable evidence path.",
                "summary": "Resource not publicly confirmable.",
                "verification_mode": evidence.get("adapter", "unknown"),
                "verified_url": evidence.get("verified_url", ""),
            }
        elif metric_eval["has_requirement"] and metric_eval["decidable"]:
            if metric_eval["approved"]:
                decision = {
                    "status": "approved",
                    "confidence": 1.0,
                    "reason": "The submitted resource was verified and the required metric threshold was satisfied.",
                    "summary": "Verified resource meets threshold.",
                    "verification_mode": evidence.get("adapter", "unknown"),
                    "verified_url": evidence.get("verified_url", ""),
                }
            else:
                metric = str(requirement.get("metric", "")).strip()
                minimum = _safe_int(requirement.get("minimum", 0))
                decision = {
                    "status": "rejected",
                    "confidence": 1.0,
                    "reason": "The verified " + metric + " evidence does not meet the required minimum of " + str(minimum) + ".",
                    "summary": "Verified metric is below threshold.",
                    "verification_mode": evidence.get("adapter", "unknown"),
                    "verified_url": evidence.get("verified_url", ""),
                }
        elif metric_eval["has_requirement"] and not metric_eval["decidable"]:
            decision = {
                "status": "rejected",
                "confidence": 1.0,
                "reason": "The resource was found, but the available stable evidence is not precise enough to prove the requested metric threshold.",
                "summary": "Metric threshold could not be confirmed from stable evidence.",
                "verification_mode": evidence.get("adapter", "unknown"),
                "verified_url": evidence.get("verified_url", ""),
            }
        else:
            def leader_fn():
                prompt = f"""
You are validating a quest submission using already-extracted evidence.

Quest title: {quest_spec.get("title", "")}
Quest objective: {quest_spec.get("objective", "")}
Required evidence type: {quest_spec.get("evidence_type", "")}
Acceptance criteria: {json.dumps(quest_spec.get("acceptance_criteria", []), sort_keys=True)}
Verification guidance: {json.dumps(quest_spec.get("verification_guidance", []), sort_keys=True)}
Brand context: {quest_spec.get("brand_context", "")}

Participant address: {participant_address}
Submission payload JSON: {json.dumps(submission_payload, sort_keys=True)}
Submission text: {evidence_text}

Normalized identity JSON: {json.dumps(identity, sort_keys=True)}
Verified evidence JSON: {json.dumps(evidence, sort_keys=True)}

Return JSON with this exact schema:
{{
  "status": "approved" | "rejected",
  "confidence": 0.0,
  "reason": "short explanation",
  "summary": "one-line summary",
  "verification_mode": "trusted-context" | "x-api" | "github-api" | "render-extract" | "payload-only",
  "verified_url": "normalized URL or empty string"
}}

Rules:
- Use the verified evidence JSON as the primary ground truth.
- Do not reject solely because a front-end page might have blockers if the adapter already produced stable evidence.
- Prefer stable identifiers, flags, and metric buckets over raw page noise.
- Reject when the evidence does not support the quest requirement or when the relevant fact is not publicly confirmable.
- Keep the reason specific.
"""
                return gl.nondet.exec_prompt(prompt, response_format="json")

            def validator_fn(leaders_res) -> bool:
                if not isinstance(leaders_res, gl.vm.Return):
                    return False

                leader = leaders_res.calldata
                if not isinstance(leader, dict):
                    return False
                if leader.get("status") not in ["approved", "rejected"]:
                    return False
                if leader.get("verification_mode") not in [
                    "trusted-context",
                    "x-api",
                    "github-api",
                    "render-extract",
                    "payload-only",
                ]:
                    return False
                if not isinstance(leader.get("verified_url", ""), str):
                    return False

                mine = leader_fn()
                return (
                    leader["status"] == mine["status"]
                    and leader["verification_mode"] == mine["verification_mode"]
                    and leader["verified_url"] == mine["verified_url"]
                )

            decision = gl.vm.run_nondet_unsafe(leader_fn, validator_fn)

        self.submission_results[submission_id] = json.dumps(
            {
                "quest_id": quest_id,
                "participant_address": participant_address,
                "submission_payload_json": submission_payload_json,
                "identity": identity,
                "evidence": evidence,
                "decision": decision,
            },
            sort_keys=True,
        )

        return self.submission_results[submission_id]

    @gl.public.view
    def get_quest(self, quest_id: str) -> str:
        return self.quests.get(quest_id, "")

    @gl.public.view
    def get_submission_result(self, submission_id: str) -> str:
        return self.submission_results.get(submission_id, "")