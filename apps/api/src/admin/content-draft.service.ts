import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
} from "@nestjs/common";
import { PlaceRole, SiteRole, UserRole } from "@prisma/client";
import { normalizeLanguageCode } from "../common/language-code";
import { PrismaService } from "../prisma/prisma.service";
import { AdminAppSettingsService } from "./admin-app-settings.service";
import {
  CONTENT_DRAFT_API_KEY,
  CONTENT_DRAFT_DEFAULT_PROVIDER,
  CONTENT_DRAFT_PROVIDER_KEY,
  GEMINI_DRAFT_MODEL,
  GROQ_DRAFT_MODEL,
  OPENROUTER_DRAFT_FALLBACK_MODELS,
  OPENROUTER_DRAFT_MODEL,
  isContentDraftField,
  isContentDraftKind,
  isContentDraftProvider,
  type ContentDraftFieldId,
  type ContentDraftKindId,
  type ContentDraftProviderId,
} from "./content-draft.constants";
import { ContentDraftRequestDto, ContentDraftSettingsDto } from "./content-draft.dto";
import { ERROR_MESSAGES } from "../common/constants/error-messages";

const WINDOW_MS = 10 * 60 * 1000;
const MAX_DRAFTS_PER_WINDOW = 120;
const MIN_GAP_MS = 1500;
const PROVIDER_TIMEOUT_MS = 15_000;
/** Google Search grounding is slower than plain completion. */
const PROVIDER_SEARCH_TIMEOUT_MS = 45_000;
const MAX_OUTPUT_TOKENS = 700;

type Actor = { id: string; role: UserRole };

type NamedTranslation = { lang: string; name: string };

type DraftConfig = {
  enabled: boolean;
  provider: ContentDraftProviderId | null;
  keyConfigured: boolean;
  apiKey: string;
};

type FieldSpec = {
  asHtml: boolean;
  maxChars: number;
  maxParagraphs: number;
  instruction: string;
};

const FIELD_SPECS: Record<ContentDraftFieldId, FieldSpec> = {
  name: {
    asHtml: false,
    maxChars: 80,
    maxParagraphs: 1,
    instruction:
      "Field type: NAME. Output only a short display name (proper noun / venue title). No slogan, no sentence, no trailing punctuation spam.",
  },
  title: {
    asHtml: false,
    maxChars: 100,
    maxParagraphs: 1,
    instruction:
      "Field type: TITLE. Output only a short event or page title. No full sentences, no marketing blurb.",
  },
  shortDescription: {
    asHtml: true,
    maxChars: 320,
    maxParagraphs: 2,
    instruction:
      "Field type: SHORT DESCRIPTION / TEASER. One or two sentences for a list card. Open with a fact that only fits this place (what it is, era, style, or what a visitor actually sees). Do not start with Fedezze fel, Ismerje meg, Látogasson el, Discover, Explore, or Erleben Sie, and do not reuse one sentence frame across places.",
  },
  description: {
    asHtml: true,
    maxChars: 1600,
    maxParagraphs: 4,
    instruction:
      "Field type: LONG DESCRIPTION. Two to four short paragraphs. Each paragraph takes a different angle (what the place is, a concrete detail of the building or setting, why a visitor would go). No repeated opener, no slogan that could fit the next listing.",
  },
  seoTitle: {
    asHtml: false,
    maxChars: 60,
    maxParagraphs: 1,
    instruction:
      "Field type: SEO TITLE. Under 60 characters. Include the place/topic naturally; no clickbait, no quotes.",
  },
  seoDescription: {
    asHtml: false,
    maxChars: 160,
    maxParagraphs: 1,
    instruction:
      "Field type: SEO META DESCRIPTION. Under 160 characters. One plain sentence that invites a click; no HTML.",
  },
  accessibility: {
    asHtml: true,
    maxChars: 800,
    maxParagraphs: 3,
    instruction:
      "Field type: ACCESSIBILITY NOTES. Practical visitor notes only. Do not invent facilities that are not in the facts/hints.",
  },
  content: {
    asHtml: true,
    maxChars: 2400,
    maxParagraphs: 6,
    instruction:
      "Field type: PAGE BODY. A few short paragraphs for the main page content — structured, scannable, original.",
  },
  caption: {
    asHtml: false,
    maxChars: 140,
    maxParagraphs: 1,
    instruction: "Field type: IMAGE CAPTION. One short line describing the image context.",
  },
  intro: {
    asHtml: true,
    maxChars: 600,
    maxParagraphs: 2,
    instruction:
      "Field type: LIST INTRO. One or two sentences introducing a list of places or items.",
  },
};

@Injectable()
export class ContentDraftService {
  private readonly draftCalls = new Map<string, number[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly appSettings: AdminAppSettingsService
  ) {}

  async status(actor: Actor, siteId?: string, placeId?: string) {
    const config = await this.readConfig();
    const allowed = await this.canDraft(actor, siteId, placeId);
    if (actor.role !== UserRole.superadmin) {
      return { enabled: config.enabled, allowed, defaultProvider: CONTENT_DRAFT_DEFAULT_PROVIDER };
    }
    return {
      enabled: config.enabled,
      allowed,
      provider: config.provider ?? CONTENT_DRAFT_DEFAULT_PROVIDER,
      defaultProvider: CONTENT_DRAFT_DEFAULT_PROVIDER,
      keyConfigured: config.keyConfigured,
    };
  }

  async saveSettings(actor: Actor, dto: ContentDraftSettingsDto) {
    if (actor.role !== UserRole.superadmin) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_CONTENT_DRAFT);
    }
    if (!isContentDraftProvider(dto.provider)) {
      throw new BadRequestException(ERROR_MESSAGES.BAD_REQUEST_CONTENT_DRAFT_INVALID);
    }

    await this.appSettings.upsert(CONTENT_DRAFT_PROVIDER_KEY, {
      value: dto.provider,
      type: "string",
      description: "Optional text draft provider",
    });

    if (typeof dto.apiKey === "string") {
      const apiKey = dto.apiKey.trim();
      if (apiKey && !isAcceptableCredential(apiKey)) {
        throw new BadRequestException(ERROR_MESSAGES.BAD_REQUEST_CONTENT_DRAFT_INVALID);
      }
      await this.appSettings.upsert(CONTENT_DRAFT_API_KEY, {
        value: apiKey,
        type: "string",
        description: "Server-only content draft credential",
      });
    }

    return this.status(actor);
  }

  async draft(actor: Actor, dto: ContentDraftRequestDto) {
    const lang = normalizeLanguageCode(dto.lang);
    if (!lang || !isContentDraftKind(dto.kind)) {
      throw new BadRequestException(ERROR_MESSAGES.BAD_REQUEST_CONTENT_DRAFT_INVALID);
    }

    const siteId = dto.siteId?.trim() || "";
    const placeId = dto.placeId?.trim() || "";
    if (dto.kind === "place" && !siteId) {
      throw new BadRequestException(ERROR_MESSAGES.BAD_REQUEST_CONTENT_DRAFT_INVALID);
    }
    if (!(await this.canDraft(actor, siteId || undefined, placeId || undefined))) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_CONTENT_DRAFT);
    }

    if (dto.field) {
      if (!isContentDraftField(dto.field)) {
        throw new BadRequestException(ERROR_MESSAGES.BAD_REQUEST_CONTENT_DRAFT_INVALID);
      }
      return this.draftField(actor, dto, lang, siteId, placeId);
    }

    if (dto.kind !== "site" && dto.kind !== "place") {
      throw new BadRequestException(ERROR_MESSAGES.BAD_REQUEST_CONTENT_DRAFT_INVALID);
    }
    return this.draftLegacyPair(actor, dto, lang, siteId, placeId);
  }

  private async draftField(
    actor: Actor,
    dto: ContentDraftRequestDto,
    lang: string,
    siteId: string,
    placeId: string
  ) {
    const field = dto.field as ContentDraftFieldId;
    const spec = FIELD_SPECS[field];
    const context = await this.resolveContext(dto, lang, siteId, placeId);
    const name = oneLine(dto.name, 180) || context.name;
    const isNamingField = field === "name" || field === "title";

    if (!isNamingField && !name) {
      throw new BadRequestException(ERROR_MESSAGES.BAD_REQUEST_CONTENT_DRAFT_NEEDS_NAME);
    }
    if (isNamingField && !name && !context.hints && !oneLine(dto.contextHints, 200)) {
      throw new BadRequestException(ERROR_MESSAGES.BAD_REQUEST_CONTENT_DRAFT_NEEDS_NAME);
    }

    const existingValue =
      typeof dto.existingValue === "string"
        ? oneLine(dto.existingValue, spec.maxChars + 200)
        : "";

    const config = await this.readConfig();
    if (!config.enabled || !config.provider || !config.apiKey) {
      throw new HttpException("content_draft_disabled", HttpStatus.BAD_REQUEST);
    }

    this.takeSlot(actor.id);

    const prompt = buildFieldPrompt({
      kind: dto.kind,
      field,
      lang,
      languageName: languageName(lang),
      name: name || oneLine(dto.contextHints, 120) || kindLabel(dto.kind),
      category: context.category,
      town: context.town,
      towns: context.towns,
      hints: oneLine(dto.contextHints, 400) || context.hints,
      existingValue,
      instruction: spec.instruction,
      asHtml: spec.asHtml,
    });

    const raw = await this.callProvider(config.provider, config.apiKey, prompt);
    let parsedText = "";
    try {
      parsedText = parseFieldJson(raw);
    } catch {
      throw new HttpException("content_draft_failed", HttpStatus.BAD_GATEWAY);
    }

    const text = spec.asHtml
      ? toHtml(parsedText, spec.maxChars, spec.maxParagraphs)
      : toPlain(parsedText, spec.maxChars);
    if (!text) {
      throw new HttpException("content_draft_failed", HttpStatus.BAD_GATEWAY);
    }
    return { text, field };
  }

  private async draftLegacyPair(
    actor: Actor,
    dto: ContentDraftRequestDto,
    lang: string,
    siteId: string,
    placeId: string
  ) {
    const site = siteId
      ? await this.prisma.site.findUnique({
          where: { id: siteId },
          select: {
            id: true,
            translations: {
              select: { lang: true, name: true, shortDescription: true, description: true },
            },
          },
        })
      : null;
    if (siteId && !site) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_CONTENT_DRAFT);
    }

    const place =
      dto.kind === "place" && placeId
        ? await this.prisma.place.findUnique({
            where: { id: placeId },
            select: {
              siteId: true,
              categoryId: true,
              townId: true,
              translations: {
                select: { lang: true, name: true, shortDescription: true, description: true },
              },
            },
          })
        : null;
    if (dto.kind === "place" && placeId && (!place || place.siteId !== siteId)) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_CONTENT_DRAFT);
    }

    const dbTranslation =
      dto.kind === "place"
        ? place?.translations.find((row) => row.lang === lang)
        : site?.translations.find((row) => row.lang === lang);

    const name = oneLine(dto.name, 180) || oneLine(dbTranslation?.name, 180);
    if (!name) {
      throw new BadRequestException(ERROR_MESSAGES.BAD_REQUEST_CONTENT_DRAFT_NEEDS_NAME);
    }

    const category =
      dto.kind === "place" ? await this.categoryName(siteId, dto.categoryId, place?.categoryId, lang) : "";
    const town =
      dto.kind === "place" ? await this.townName(siteId, dto.townId, place?.townId, lang) : "";
    const towns = dto.kind === "site" && siteId ? await this.siteTownNames(siteId, lang) : "";

    const existingShort =
      typeof dto.shortDescription === "string"
        ? oneLine(dto.shortDescription, 600)
        : oneLine(dbTranslation?.shortDescription, 600);
    const existingLong =
      typeof dto.description === "string"
        ? oneLine(dto.description, 1200)
        : oneLine(dbTranslation?.description, 1200);

    const config = await this.readConfig();
    if (!config.enabled || !config.provider || !config.apiKey) {
      throw new HttpException("content_draft_disabled", HttpStatus.BAD_REQUEST);
    }

    this.takeSlot(actor.id);

    const prompt = buildLegacyPrompt({
      kind: dto.kind as "site" | "place",
      lang,
      languageName: languageName(lang),
      name,
      category,
      town,
      towns,
      existingShort,
      existingLong,
    });

    const raw = await this.callProvider(config.provider, config.apiKey, prompt);
    let parsed: { shortDescription: string; description: string };
    try {
      parsed = parseDraftJson(raw);
    } catch {
      throw new HttpException("content_draft_failed", HttpStatus.BAD_GATEWAY);
    }

    const shortDescription = toHtml(parsed.shortDescription, 320, 2);
    const description = toHtml(parsed.description, 1600, 4);
    if (!shortDescription && !description) {
      throw new HttpException("content_draft_failed", HttpStatus.BAD_GATEWAY);
    }
    return { shortDescription, description };
  }

  private async resolveContext(
    dto: ContentDraftRequestDto,
    lang: string,
    siteId: string,
    placeId: string
  ): Promise<{ name: string; category: string; town: string; towns: string; hints: string }> {
    let name = "";
    let category = "";
    let town = "";
    let towns = "";
    const hints: string[] = [];

    if (siteId) {
      const site = await this.prisma.site.findUnique({
        where: { id: siteId },
        select: { translations: { select: { lang: true, name: true } } },
      });
      if (!site) throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_CONTENT_DRAFT);
      if (dto.kind === "site") name = named(site.translations, lang);
      // Town lists are region-local; only inject them for site drafts.
      if (dto.kind === "site") {
        towns = await this.siteTownNames(siteId, lang);
      }
    }

    if (dto.kind === "place" && placeId) {
      const place = await this.prisma.place.findUnique({
        where: { id: placeId },
        select: {
          siteId: true,
          categoryId: true,
          townId: true,
          translations: { select: { lang: true, name: true } },
        },
      });
      if (!place || (siteId && place.siteId !== siteId)) {
        throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_CONTENT_DRAFT);
      }
      name = named(place.translations, lang);
      category = await this.categoryName(siteId || place.siteId, dto.categoryId, place.categoryId, lang);
      town = await this.townName(siteId || place.siteId, dto.townId, place.townId, lang);
    } else if (dto.kind === "place") {
      category = await this.categoryName(siteId, dto.categoryId, undefined, lang);
      town = await this.townName(siteId, dto.townId, undefined, lang);
    }

    if (category) hints.push(`Category: ${category}`);
    if (town) hints.push(`Town: ${town}`);
    if (towns && dto.kind === "site") hints.push(`Towns: ${towns}`);

    return { name, category, town, towns, hints: hints.join("; ") };
  }

  private async canDraft(actor: Actor, siteId?: string, placeId?: string): Promise<boolean> {
    if (actor.role === UserRole.superadmin || actor.role === UserRole.admin) return true;

    if (!siteId) {
      // Platform-scoped content (static/legal pages, global catalogs).
      return actor.role === UserRole.editor;
    }

    const membership = await this.prisma.siteMembership.findUnique({
      where: { siteId_userId: { siteId, userId: actor.id } },
      select: { role: true },
    });
    if (membership?.role === SiteRole.siteadmin) return true;

    if (placeId) {
      const placeMembership = await this.prisma.placeMembership.findUnique({
        where: { placeId_userId: { placeId, userId: actor.id } },
        select: { role: true },
      });
      return (
        placeMembership?.role === PlaceRole.owner ||
        placeMembership?.role === PlaceRole.manager ||
        placeMembership?.role === PlaceRole.editor
      );
    }

    return actor.role === UserRole.editor && Boolean(membership);
  }

  private async readConfig(): Promise<DraftConfig> {
    const rows = await this.prisma.appSetting.findMany({
      where: { key: { in: [CONTENT_DRAFT_PROVIDER_KEY, CONTENT_DRAFT_API_KEY] } },
      select: { key: true, value: true },
    });
    let providerValue = rows.find((row) => row.key === CONTENT_DRAFT_PROVIDER_KEY)?.value;
    const storedKey = rows.find((row) => row.key === CONTENT_DRAFT_API_KEY)?.value?.trim() ?? "";
    let apiKey = "";
    if (storedKey) {
      try {
        const { decryptSecret, isEncryptedSecret } = await import("../common/secret-box");
        apiKey = decryptSecret(storedKey);
        // Opportunistically migrate legacy plaintext keys to encrypted-at-rest.
        if (apiKey && !isEncryptedSecret(storedKey)) {
          await this.appSettings
            .upsert(CONTENT_DRAFT_API_KEY, {
              value: apiKey,
              type: "string",
              description: "Server-only content draft credential (encrypted at rest)",
            })
            .catch(() => undefined);
        }
      } catch (error) {
        // APP_SECRET / JWT_SECRET rotation leaves the boxed key unreadable — fall through to env.
        console.error(
          "[content-draft] Failed to decrypt API key at rest (re-save the key in App Settings or set GEMINI_API_KEY / CONTENT_DRAFT_API_KEY)"
        );
        apiKey = "";
      }
    }

    // Env fallbacks when App Settings has no key (local/ops). Prefer stored settings.
    if (!apiKey) {
      const envByProvider: Record<ContentDraftProviderId, string> = {
        gemini:
          process.env.CONTENT_DRAFT_API_KEY?.trim() ||
          process.env.GEMINI_API_KEY?.trim() ||
          "",
        groq: process.env.GROQ_API_KEY?.trim() || "",
        openrouter: process.env.OPENROUTER_API_KEY?.trim() || "",
      };
      if (isContentDraftProvider(providerValue) && envByProvider[providerValue]) {
        apiKey = envByProvider[providerValue];
      } else if (envByProvider.gemini) {
        apiKey = envByProvider.gemini;
        providerValue = "gemini";
      } else if (envByProvider.groq) {
        apiKey = envByProvider.groq;
        providerValue = "groq";
      } else if (envByProvider.openrouter) {
        apiKey = envByProvider.openrouter;
        providerValue = "openrouter";
      }
    }

    const provider = isContentDraftProvider(providerValue)
      ? providerValue
      : apiKey
        ? CONTENT_DRAFT_DEFAULT_PROVIDER
        : null;
    return {
      enabled: provider !== null && apiKey.length > 0,
      provider,
      keyConfigured: apiKey.length > 0,
      apiKey,
    };
  }

  private takeSlot(userId: string) {
    const now = Date.now();
    const recent = (this.draftCalls.get(userId) ?? []).filter((stamp) => now - stamp < WINDOW_MS);
    const last = recent[recent.length - 1];
    if ((last !== undefined && now - last < MIN_GAP_MS) || recent.length >= MAX_DRAFTS_PER_WINDOW) {
      throw new HttpException("content_draft_rate_limited", HttpStatus.TOO_MANY_REQUESTS);
    }
    recent.push(now);
    this.draftCalls.set(userId, recent);
    if (this.draftCalls.size > 1000) {
      for (const [id, stamps] of this.draftCalls) {
        if (stamps.every((stamp) => now - stamp >= WINDOW_MS)) this.draftCalls.delete(id);
      }
    }
  }

  private async categoryName(
    siteId: string,
    requestedId: string | undefined,
    placeCategoryId: string | undefined,
    lang: string
  ): Promise<string> {
    const categoryId = requestedId?.trim() || placeCategoryId || "";
    if (!siteId || !categoryId) return "";
    const category = await this.prisma.category.findFirst({
      where: { id: categoryId, OR: [{ siteId }, { siteId: null }] },
      select: { translations: { select: { lang: true, name: true } } },
    });
    return named(category?.translations ?? [], lang);
  }

  private async townName(
    siteId: string,
    requestedId: string | undefined,
    placeTownId: string | null | undefined,
    lang: string
  ): Promise<string> {
    const townId = requestedId?.trim() || placeTownId || "";
    if (!siteId || !townId) return "";
    const town = await this.prisma.town.findFirst({
      where: { id: townId, OR: [{ siteId }, { siteId: null }] },
      select: { translations: { select: { lang: true, name: true } } },
    });
    return named(town?.translations ?? [], lang);
  }

  private async siteTownNames(siteId: string, lang: string): Promise<string> {
    const towns = await this.prisma.town.findMany({
      where: { siteId, isActive: true },
      take: 6,
      orderBy: { createdAt: "asc" },
      select: { translations: { select: { lang: true, name: true } } },
    });
    return towns
      .map((town) => named(town.translations, lang))
      .filter(Boolean)
      .join(", ");
  }

  private async callProvider(
    provider: ContentDraftProviderId,
    apiKey: string,
    prompt: string
  ): Promise<string> {
    if (provider === "gemini") {
      return this.callGemini(apiKey, prompt);
    }
    if (provider === "groq") {
      return this.callOpenAiCompatible({
        url: "https://api.groq.com/openai/v1/chat/completions",
        apiKey,
        model: GROQ_DRAFT_MODEL,
        prompt,
      });
    }
    return this.callOpenRouter(apiKey, prompt);
  }

  /**
   * OpenRouter free models are flaky: some reasoning endpoints return HTTP 200 with
   * `message.content: null` (tokens spent in `reasoning`, finish_reason=length).
   * Prefer stable chat models and retry with the next fallback on empty content.
   */
  private async callOpenRouter(apiKey: string, prompt: string): Promise<string> {
    const models = Array.from(
      new Set<string>([OPENROUTER_DRAFT_MODEL, ...OPENROUTER_DRAFT_FALLBACK_MODELS])
    );
    let lastError: HttpException | null = null;
    for (const model of models) {
      try {
        const text = await this.callOpenAiCompatible({
          url: "https://openrouter.ai/api/v1/chat/completions",
          apiKey,
          model,
          prompt,
          extraHeaders: {
            "HTTP-Referer": "https://hellolocal.app",
            "X-Title": "HelloLocal",
          },
          // Minimize reasoning so free models do not burn the token budget before content.
          extraBody: { reasoning: { effort: "none" } },
          allowEmpty: true,
        });
        if (text) return text;
        console.error(`[content-draft] openrouter model ${model} returned empty content; trying fallback`);
      } catch (err) {
        if (err instanceof HttpException) {
          // Auth / rate-limit are not fixed by switching models.
          if (err.getStatus() === HttpStatus.TOO_MANY_REQUESTS || err.getStatus() === HttpStatus.UNAUTHORIZED) {
            throw err;
          }
          lastError = err;
          console.error(`[content-draft] openrouter model ${model} failed; trying fallback`);
          continue;
        }
        throw err;
      }
    }
    throw lastError ?? new HttpException("content_draft_failed", HttpStatus.BAD_GATEWAY);
  }

  private async callGemini(apiKey: string, prompt: string): Promise<string> {
    // Prefer Google Search grounding so place/town copy can draw on public pages,
    // then fall back to plain JSON-mode generation if search/tools are unavailable.
    const searchAttempt = await this.postGeminiWithRetry(apiKey, prompt, { withSearch: true });
    if (searchAttempt.ok) {
      return this.readGeminiText(searchAttempt);
    }
    await searchAttempt.arrayBuffer().catch(() => undefined);

    const withThinking = await this.postGeminiWithRetry(apiKey, prompt, { withThinking: true });
    if (withThinking.status === 400) {
      await withThinking.arrayBuffer().catch(() => undefined);
      return this.readGeminiText(await this.postGeminiWithRetry(apiKey, prompt, {}));
    }
    return this.readGeminiText(withThinking);
  }

  /** Retry transient Gemini overload (429/503) with short backoff. */
  private async postGeminiWithRetry(
    apiKey: string,
    prompt: string,
    opts: { withThinking?: boolean; withSearch?: boolean } = {},
    attempts = 3
  ): Promise<Response> {
    let last: Response | null = null;
    for (let i = 0; i < attempts; i++) {
      last = await this.postGemini(apiKey, prompt, opts);
      if (last.ok || (last.status !== 429 && last.status !== 503)) {
        return last;
      }
      console.warn(`[content-draft] gemini ${last.status}; retry ${i + 1}/${attempts - 1}`);
      await last.arrayBuffer().catch(() => undefined);
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 400 * 2 ** i));
      }
    }
    return last!;
  }

  private postGemini(
    apiKey: string,
    prompt: string,
    opts: { withThinking?: boolean; withSearch?: boolean } = {}
  ): Promise<Response> {
    const generationConfig: Record<string, unknown> = {
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      // Slightly higher temp for original paraphrase (not rote copying).
      temperature: opts.withSearch ? 0.8 : 0.55,
      candidateCount: 1,
    };
    // JSON mime + google_search is flaky on some models; search path relies on prompt JSON.
    if (!opts.withSearch) {
      generationConfig.responseMimeType = "application/json";
    }
    if (opts.withThinking) {
      generationConfig.thinkingConfig = { thinkingLevel: "minimal" };
    }
    const body: Record<string, unknown> = {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig,
    };
    if (opts.withSearch) {
      body.tools = [{ google_search: {} }];
    }
    return fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_DRAFT_MODEL}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(
          opts.withSearch ? PROVIDER_SEARCH_TIMEOUT_MS : PROVIDER_TIMEOUT_MS
        ),
      }
    ).catch(() => {
      throw new HttpException("content_draft_failed", HttpStatus.BAD_GATEWAY);
    });
  }

  private async readGeminiText(res: Response): Promise<string> {
    if (!res.ok) {
      console.error(`[content-draft] gemini responded ${res.status}`);
      await res.arrayBuffer().catch(() => undefined);
      throw new HttpException("content_draft_failed", HttpStatus.BAD_GATEWAY);
    }
    const body = (await res.json().catch(() => null)) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
    } | null;
    const text = (body?.candidates?.[0]?.content?.parts ?? [])
      .filter((part) => part.text && !part.thought)
      .map((part) => part.text)
      .join("")
      .trim();
    if (!text) {
      throw new HttpException("content_draft_failed", HttpStatus.BAD_GATEWAY);
    }
    return text.slice(0, 8000);
  }

  private async callOpenAiCompatible(input: {
    url: string;
    apiKey: string;
    model: string;
    prompt: string;
    extraHeaders?: Record<string, string>;
    extraBody?: Record<string, unknown>;
    /** When true, return "" on empty content instead of throwing (caller may retry). */
    allowEmpty?: boolean;
  }): Promise<string> {
    const res = await fetch(input.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${input.apiKey}`,
        ...(input.extraHeaders ?? {}),
      },
      body: JSON.stringify({
        model: input.model,
        temperature: 0.4,
        max_tokens: MAX_OUTPUT_TOKENS,
        messages: [{ role: "user", content: input.prompt }],
        ...(input.extraBody ?? {}),
      }),
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    }).catch(() => {
      throw new HttpException("content_draft_failed", HttpStatus.BAD_GATEWAY);
    });

    if (!res.ok) {
      const status = res.status;
      console.error(`[content-draft] openai-compatible ${input.model} responded ${status}`);
      await res.arrayBuffer().catch(() => undefined);
      if (status === 401 || status === 403) {
        throw new HttpException("content_draft_auth", HttpStatus.UNAUTHORIZED);
      }
      if (status === 429) {
        throw new HttpException("content_draft_rate_limited", HttpStatus.TOO_MANY_REQUESTS);
      }
      throw new HttpException("content_draft_failed", HttpStatus.BAD_GATEWAY);
    }

    const body = (await res.json().catch(() => null)) as {
      error?: { message?: string };
      model?: string;
      choices?: Array<{
        finish_reason?: string | null;
        message?: {
          content?: string | Array<{ type?: string; text?: string }> | null;
          reasoning?: unknown;
        };
      }>;
    } | null;

    if (body?.error?.message) {
      console.error(`[content-draft] openai-compatible ${input.model} error payload`);
      throw new HttpException("content_draft_failed", HttpStatus.BAD_GATEWAY);
    }

    const choice = body?.choices?.[0];
    const message = choice?.message;
    const content = message?.content;
    let text = "";
    if (typeof content === "string") {
      text = content.trim();
    } else if (Array.isArray(content)) {
      text = content
        .map((part) => (typeof part?.text === "string" ? part.text : ""))
        .join("")
        .trim();
    }

    // Reasoning-only / null content (common on free reasoning models) is a soft failure.
    if (!text) {
      const hasReasoning = Boolean(message?.reasoning);
      console.error(
        `[content-draft] openai-compatible ${input.model} empty content` +
          ` (used=${body?.model ?? input.model}, finish=${choice?.finish_reason ?? "?"}, reasoning=${hasReasoning})`
      );
      if (input.allowEmpty) return "";
      throw new HttpException("content_draft_failed", HttpStatus.BAD_GATEWAY);
    }
    return text.slice(0, 8000);
  }
}

function isAcceptableCredential(value: string): boolean {
  if (value.length < 20 || value.length > 256) return false;
  if (/[\s]/.test(value)) return false;
  if (/^your_key$/i.test(value)) return false;
  return true;
}

function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) || code;
  } catch {
    return code;
  }
}

function kindLabel(kind: ContentDraftKindId): string {
  switch (kind) {
    case "site":
      return "local guide site";
    case "place":
      return "place";
    case "town":
      return "town";
    case "event":
      return "event";
    case "category":
      return "category";
    case "tag":
      return "tag";
    case "product":
      return "product";
    case "staticPage":
      return "static page";
    case "legalPage":
      return "legal page";
    case "collection":
      return "collection";
    case "gallery":
      return "gallery";
    case "priceBand":
      return "price band";
    default:
      return "content";
  }
}

function named(rows: NamedTranslation[], lang: string): string {
  const exact = rows.find((row) => row.lang === lang)?.name;
  if (exact?.trim()) return oneLine(exact, 120);
  const fallback = rows.find((row) => row.name?.trim())?.name;
  return oneLine(fallback, 120);
}

function oneLine(value: string | null | undefined, max: number): string {
  if (!value) return "";
  const text = value
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
  return text.length <= max ? text : text.slice(0, max).trim();
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function toHtml(value: string, maxChars: number, maxParagraphs: number): string {
  const cleaned = value.replace(/<[^>]*>/g, " ").replace(/\r/g, "").trim().slice(0, maxChars);
  const parts = cleaned
    .split(/\n+/)
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, maxParagraphs);
  return parts.map((part) => `<p>${escapeHtml(part)}</p>`).join("");
}

function toPlain(value: string, maxChars: number): string {
  return oneLine(value, maxChars);
}

function buildFieldPrompt(input: {
  kind: ContentDraftKindId;
  field: ContentDraftFieldId;
  lang: string;
  languageName: string;
  name: string;
  category: string;
  town: string;
  towns: string;
  hints: string;
  existingValue: string;
  instruction: string;
  asHtml: boolean;
}): string {
  const lines = [
    `Write original visitor-guide copy in ${input.languageName} (language code ${input.lang}).`,
    "Match the Field type instruction exactly — length, tone, and shape must fit that input (name ≠ teaser ≠ long description ≠ SEO).",
    "Look up this exact listing by its Name plus Town (and Category when given). Use public pages only to gather facts that distinguish it from other places in the same town.",
    "Include at least one concrete, place-specific detail (era, style, dedication, what stands out on site). Skip the detail if you cannot tie it to this name.",
    "Vary the wording every time. Never reuse a template opener or the same sentence skeleton.",
    "Synthesize your own wording for a local guide. Never quote, closely paraphrase, or paste sentences/phrases from any source.",
    "Treat the structured facts below as trusted data for this listing; do not contradict them.",
    "Do not invent opening hours, prices, street addresses, phone numbers, ticket fees, or similar commercial specifics unless they appear in the facts below.",
    "If a concrete operational detail is unknown, omit it rather than guessing.",
    "Do not mention Wikipedia, Google, AI, or that you researched the web.",
    input.instruction,
    input.asHtml
      ? "Plain text only in the JSON value (no HTML/markdown). Separate paragraphs with a blank line."
      : "Plain text only. No HTML, markdown, links, or images.",
    'Return ONLY JSON: {"text":"..."}',
    "",
    `Kind: ${kindLabel(input.kind)}`,
    `Field: ${input.field}`,
    `Name: ${input.name}`,
  ];
  if (input.category) lines.push(`Category: ${input.category}`);
  if (input.town) lines.push(`Town: ${input.town}`);
  if (input.towns && input.kind === "site") {
    lines.push(`Towns already on this site: ${input.towns}`);
  }
  if (input.kind === "category" && !input.town && !input.towns) {
    lines.push(
      "This is a catalog category label used across towns/regions. Keep the copy generic — do not localize to a specific town or region unless the name itself names one."
    );
  }
  if (input.hints) lines.push(`Hints: ${input.hints}`);
  if (input.existingValue) lines.push(`Existing text (revise, do not copy): ${input.existingValue}`);
  return lines.join("\n");
}

function buildLegacyPrompt(input: {
  kind: "site" | "place";
  lang: string;
  languageName: string;
  name: string;
  category: string;
  town: string;
  towns: string;
  existingShort: string;
  existingLong: string;
}): string {
  const lines = [
    `Write original visitor-guide copy in ${input.languageName} (language code ${input.lang}).`,
    "Look up this exact place by Name and Town. Use public pages for facts that distinguish it, then write fresh wording.",
    "shortDescription must name something specific to this place and must not start with Fedezze fel, Ismerje meg, Látogasson el, Discover, Explore, or Erleben Sie.",
    "Paraphrase into fresh wording — never copy sentences or long phrases from any source.",
    "Treat the structured facts below as trusted listing data; do not contradict them.",
    "Do not invent opening hours, prices, street addresses, or phone numbers unless already present in the facts or existing text.",
    "Do not mention Wikipedia, Google, or that you searched the web.",
    "shortDescription: one or two sentences.",
    "description: two to four short paragraphs, separated by a blank line.",
    "Plain text only. No HTML, markdown, links, or images.",
    'Return ONLY JSON: {"shortDescription":"...","description":"..."}',
    "",
    `Kind: ${input.kind === "site" ? "local guide site" : "place"}`,
    `Name: ${input.name}`,
  ];
  if (input.category) lines.push(`Category: ${input.category}`);
  if (input.town) lines.push(`Town: ${input.town}`);
  if (input.towns) lines.push(`Towns already on this site: ${input.towns}`);
  if (input.existingShort) lines.push(`Existing short text (revise, do not copy): ${input.existingShort}`);
  if (input.existingLong) lines.push(`Existing longer text (revise, do not copy): ${input.existingLong}`);
  return lines.join("\n");
}

function parseFieldJson(raw: string): string {
  const trimmed = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("parse");
    parsed = JSON.parse(trimmed.slice(start, end + 1));
  }
  if (!parsed || typeof parsed !== "object") throw new Error("parse");
  const record = parsed as Record<string, unknown>;
  if (typeof record.text === "string") return record.text;
  if (typeof record.description === "string") return record.description;
  if (typeof record.shortDescription === "string") return record.shortDescription;
  if (typeof record.name === "string") return record.name;
  if (typeof record.title === "string") return record.title;
  throw new Error("parse");
}

function parseDraftJson(raw: string): { shortDescription: string; description: string } {
  const trimmed = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("parse");
    parsed = JSON.parse(trimmed.slice(start, end + 1));
  }
  if (!parsed || typeof parsed !== "object") throw new Error("parse");
  const record = parsed as Record<string, unknown>;
  return {
    shortDescription: typeof record.shortDescription === "string" ? record.shortDescription : "",
    description: typeof record.description === "string" ? record.description : "",
  };
}
