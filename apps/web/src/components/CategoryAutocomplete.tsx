// src/components/CategoryAutocomplete.tsx
import { useTranslation } from "react-i18next";
import { AdminAutocomplete } from "./AdminAutocomplete";
import { BaseAutocomplete, AutocompleteItem } from "./BaseAutocomplete";
import { getTranslation, getHuTranslation } from "../utils/langHelpers";
import type { Lang } from "../types/enums";

interface Category extends AutocompleteItem {
  id: string;
  translations: Array<{ lang: string; name: string }>;
}

interface CategoryAutocompletePropsBase {
  categories: Category[];
  placeholder?: string;
  label?: string;
  required?: boolean;
  error?: string;
}

interface CategoryAutocompletePropsMultiple extends CategoryAutocompletePropsBase {
  multiple: true;
  selectedCategoryIds: string[];
  onChange: (categoryIds: string[]) => void;
}

interface CategoryAutocompletePropsSingle extends CategoryAutocompletePropsBase {
  multiple?: false;
  selectedCategoryId: string;
  onChange: (categoryId: string) => void;
}

type CategoryAutocompleteProps =
  | CategoryAutocompletePropsMultiple
  | CategoryAutocompletePropsSingle;

export function CategoryAutocomplete(props: CategoryAutocompleteProps) {
  const { t, i18n } = useTranslation();
  const { categories, placeholder, label, required = false, error } = props;
  const defaultPlaceholder = placeholder || t("admin.selectCategoryPlaceholder");
  const multiple = props.multiple === true;
  const currentLang = i18n.language;

  const selectedCategoryIds: string[] = multiple
    ? (props as CategoryAutocompletePropsMultiple).selectedCategoryIds || []
    : (props as CategoryAutocompletePropsSingle).selectedCategoryId &&
        (props as CategoryAutocompletePropsSingle).selectedCategoryId !== ""
      ? [(props as CategoryAutocompletePropsSingle).selectedCategoryId]
      : [];

  const getCategoryName = (category: Category) => {
    const currentLangCode = currentLang.split("-")[0] as Lang;
    const translation =
      getTranslation(category.translations, currentLangCode, true) ||
      getHuTranslation(category.translations);
    return translation?.name || category.id;
  };

  // Single-select shares AdminAutocomplete chrome with town/parent/price fields.
  if (!multiple) {
    const { selectedCategoryId, onChange } = props as CategoryAutocompletePropsSingle;
    return (
      <AdminAutocomplete
        label={label || t("admin.categories")}
        required={required}
        value={selectedCategoryId || ""}
        options={categories.map((category) => ({
          value: category.id,
          label: getCategoryName(category),
        }))}
        placeholder={placeholder || defaultPlaceholder}
        clearOptionLabel={required ? placeholder || defaultPlaceholder : undefined}
        error={error}
        onChange={onChange}
      />
    );
  }

  const { onChange } = props as CategoryAutocompletePropsMultiple;

  return (
    <BaseAutocomplete
      items={categories}
      selectedItemIds={selectedCategoryIds}
      onSelect={(categoryId) => onChange([...selectedCategoryIds, categoryId])}
      onRemove={(categoryId) =>
        onChange(selectedCategoryIds.filter((id) => id !== categoryId))
      }
      getItemName={getCategoryName}
      placeholder={placeholder || defaultPlaceholder}
      label={label || t("admin.categories")}
      required={required}
      error={error}
      multiple
    />
  );
}
