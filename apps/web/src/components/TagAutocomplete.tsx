// Shared admin tag picker: multi-select chips, scoped catalog, create-on-type.
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { BaseAutocomplete, AutocompleteItem } from "./BaseAutocomplete";
import { findOrCreateTag } from "../api/admin.api";
import { getTranslation, getHuTranslation } from "../utils/langHelpers";
import type { Lang } from "../types/enums";
import { notifyEntityChanged } from "../hooks/useAdminCache";

export interface TagOption extends AutocompleteItem {
  id: string;
  siteId?: string | null;
  translations: Array<{ lang: string; name: string }>;
}

interface TagAutocompleteProps {
  tags: TagOption[];
  selectedTagIds: string[];
  onChange: (tagIds: string[]) => void;
  /** Called when the local catalog grows (create-on-type). */
  onTagsChange?: (tags: TagOption[]) => void;
  /**
   * Default create scope: selected region id, or null/undefined for global
   * when no region is in context.
   */
  createScopeSiteId?: string | null;
  placeholder?: string;
  label?: string;
  lang?: string;
}

export function TagAutocomplete({
  tags,
  selectedTagIds,
  onChange,
  onTagsChange,
  createScopeSiteId = null,
  placeholder,
  label,
  lang,
}: TagAutocompleteProps) {
  const { t, i18n } = useTranslation();
  const [localTags, setLocalTags] = useState<TagOption[]>(tags);
  useEffect(() => {
    setLocalTags(tags);
  }, [tags]);
  const catalog = localTags;
  const currentLang = ((lang || i18n.language || "hu").split("-")[0] || "hu") as Lang;

  const items = useMemo(() => catalog, [catalog]);

  const getTagName = (tag: TagOption) => {
    const translation =
      getTranslation(tag.translations, currentLang, true) || getHuTranslation(tag.translations);
    return translation?.name || tag.translations[0]?.name || tag.id;
  };

  const syncCatalog = (next: TagOption[]) => {
    setLocalTags(next);
    onTagsChange?.(next);
  };

  const handleSelect = (tagId: string) => {
    if (selectedTagIds.includes(tagId)) return;
    onChange([...selectedTagIds, tagId]);
  };

  const handleRemove = (tagId: string) => {
    onChange(selectedTagIds.filter((id) => id !== tagId));
  };

  const handleCreate = async (name: string) => {
    const created = await findOrCreateTag({
      name,
      siteId: createScopeSiteId ?? null,
      lang: currentLang,
    });
    const option: TagOption = {
      id: created.id,
      siteId: created.siteId ?? null,
      translations: created.translations || [{ lang: currentLang, name }],
    };
    const withoutDup = catalog.filter((tag) => tag.id !== option.id);
    syncCatalog([...withoutDup, option]);
    if (!selectedTagIds.includes(option.id)) {
      onChange([...selectedTagIds, option.id]);
    }
    notifyEntityChanged("tags");
  };

  return (
    <BaseAutocomplete
      items={items}
      selectedItemIds={selectedTagIds}
      onSelect={handleSelect}
      onRemove={handleRemove}
      getItemName={getTagName}
      placeholder={placeholder || t("admin.addTags", { defaultValue: "Add tags…" })}
      label={label || t("admin.tags")}
      multiple
      onCreate={handleCreate}
      createLabel={(input) =>
        t("admin.createTagNamed", {
          name: input,
          defaultValue: `Create tag “${input}”`,
        })
      }
    />
  );
}
