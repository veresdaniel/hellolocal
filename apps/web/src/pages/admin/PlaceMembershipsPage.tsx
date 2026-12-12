// src/pages/admin/PlaceMembershipsPage.tsx
import { useTranslation } from "react-i18next";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useState, useEffect, useContext, useMemo } from "react";
import { AuthContext } from "../../contexts/AuthContext";
import { useAdminSite } from "../../contexts/useAdminSite";
import {
  getPlaceMemberships,
  createPlaceMembership,
  updatePlaceMembership,
  deletePlaceMembership,
  getPlaces,
  getUsers,
  type PlaceMembership,
  type CreatePlaceMembershipDto,
  type UpdatePlaceMembershipDto,
  type User,
} from "../../api/admin.api";
import {
  AdminResponsiveTable,
  type TableColumn,
  type CardField,
} from "../../components/AdminResponsiveTable";
import { AdminHierarchyFilters } from "../../components/AdminHierarchyFilters";
import { AdminPageHeader } from "../../components/AdminPageHeader";
import { AdminAutocomplete } from "../../components/AdminAutocomplete";
import { useAdminFormSaveGate } from "../../hooks/useAdminFormSaveGate";
import { useAdminHierarchyFilters } from "../../hooks/useAdminHierarchyFilters";
import { isSuperadmin as checkIsSuperadmin } from "../../utils/roleHelpers";
import type { Place } from "../../types/place";
import { formatPersonName } from "../../utils/personName";

export function PlaceMembershipsPage() {
  const {t, i18n} = useTranslation();
  const authContext = useContext(AuthContext);
  const currentUser = authContext?.user ?? null;
  const { selectedSiteId } = useAdminSite();
  const hierarchy = useAdminHierarchyFilters();
  usePageTitle("admin.placeMemberships");
  const isSuperadmin = currentUser?.role ? checkIsSuperadmin(currentUser.role) : false;
  // Region-bound users (siteadmin/editor tied to a régió): no Régió switcher — same as header SiteSelector.
  const canPickRegion = isSuperadmin;
  const [memberships, setMemberships] = useState<PlaceMembership[]>([]);
  const [places, setPlaces] = useState<Place[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [currentUserPlaceRole, setCurrentUserPlaceRole] = useState<
    "owner" | "manager" | "editor" | null
  >(null);
  const [formData, setFormData] = useState({
    placeId: "",
    userId: "",
    role: "editor" as "owner" | "manager" | "editor",
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const formActive = isCreating || !!editingId;
  const { saveDisabled } = useAdminFormSaveGate({
    active: formActive,
    mode: editingId ? "update" : "create",
    sessionKey: editingId || (isCreating ? "new" : null),
    value: formData,
    requiredValid: Boolean(
      formData.placeId.trim() && formData.userId.trim() && formData.role
    ),
  });

  useEffect(() => {
    loadUsers();
  }, []);

  useEffect(() => {
    if (selectedSiteId) {
      loadPlaces();
      loadMemberships();
      return;
    }
    // No régió selected → no place options (region-bound "or none")
    setPlaces([]);
    setMemberships([]);
    setIsLoading(false);
  }, [selectedSiteId]);

  // Check current user's place role when placeId changes
  useEffect(() => {
    if (formData.placeId && currentUser?.id) {
      checkCurrentUserPlaceRole(formData.placeId);
    } else {
      setCurrentUserPlaceRole(null);
    }
  }, [formData.placeId, currentUser?.id]);

  const loadPlaces = async () => {
    if (!selectedSiteId) return;
    try {
      const data = await getPlaces(selectedSiteId);
      // Handle both array and paginated response
      const placesArray = Array.isArray(data) ? data : data?.places || [];
      setPlaces(placesArray);
    } catch (err) {
      console.error("Failed to load places", err);
      setPlaces([]); // Set empty array on error
    }
  };

  const loadUsers = async () => {
    try {
      const data = await getUsers();
      setUsers(data);
    } catch (err) {
      console.error("Failed to load users", err);
    }
  };

  const loadMemberships = async () => {
    setIsLoading(true);
    setError(null);
    try {
      // Full list for the region; client filters by hierarchy.matchingPlaceIds.
      // Pass userId only when checking the actor's own role (checkCurrentUserPlaceRole).
      const data = await getPlaceMemberships();
      setMemberships(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("admin.errors.loadPlaceMembershipsFailed"));
    } finally {
      setIsLoading(false);
    }
  };

  const checkCurrentUserPlaceRole = async (placeId: string) => {
    if (!currentUser?.id) return;
    try {
      const data = await getPlaceMemberships(placeId, currentUser.id);
      const membership = data.find((m) => m.placeId === placeId && m.userId === currentUser.id);
      setCurrentUserPlaceRole((membership?.role as "owner" | "manager" | "editor" | null) || null);
    } catch (err) {
      console.error("Failed to check place role", err);
      setCurrentUserPlaceRole(null);
    }
  };

  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};
    if (!formData.placeId.trim()) errors.placeId = t("admin.validation.placeRequired");
    if (!formData.userId.trim()) errors.userId = t("admin.validation.userRequired");
    if (!formData.role) errors.role = t("admin.validation.roleRequired");

    // RBAC: Manager cannot assign owner role
    if (
      formData.role === "owner" &&
      currentUserPlaceRole === "manager" &&
      !isSuperadmin &&
      currentUser?.role !== "admin"
    ) {
      errors.role = t("admin.errors.managerCannotAssignOwner");
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleCreate = async () => {
    if (!validateForm()) return;

    try {
      const dto: CreatePlaceMembershipDto = {
        placeId: formData.placeId,
        userId: formData.userId,
        role: formData.role,
      };
      await createPlaceMembership(dto);
      setIsCreating(false);
      resetForm();
      await loadMemberships();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("admin.errors.createPlaceMembershipFailed"));
    }
  };

  const handleUpdate = async (id: string) => {
    if (!validateForm()) return;

    try {
      const dto: UpdatePlaceMembershipDto = {
        role: formData.role,
      };
      await updatePlaceMembership(id, dto);
      setEditingId(null);
      resetForm();
      await loadMemberships();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("admin.errors.updatePlaceMembershipFailed"));
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm(t("admin.confirmations.deletePlaceMembership"))) return;

    try {
      await deletePlaceMembership(id);
      await loadMemberships();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("admin.errors.deletePlaceMembershipFailed"));
    }
  };

  const resetForm = () => {
    setFormData({
      placeId: "",
      userId: "",
      role: "editor",
    });
    setFormErrors({});
  };

  const startEdit = (membership: PlaceMembership) => {
    setEditingId(membership.id);
    setFormData({
      placeId: membership.placeId,
      userId: membership.userId,
      role: membership.role,
    });
    // Check current user's role for this place
    if (membership.placeId && currentUser?.id) {
      checkCurrentUserPlaceRole(membership.placeId);
    }
  };

  // Scope list to places in the selected régió (town/place further narrow matchingPlaceIds).
  // Superadmin can change régió; region-bound users stay on their assigned site.
  // Skip while options load so the list does not flash empty.
  const placeIdSet = useMemo(() => {
    if (!selectedSiteId || hierarchy.isLoadingOptions) return null;
    return new Set(hierarchy.matchingPlaceIds);
  }, [selectedSiteId, hierarchy.isLoadingOptions, hierarchy.matchingPlaceIds]);
  const filteredMemberships = memberships.filter((membership) => {
    if (placeIdSet && !placeIdSet.has(membership.placeId)) return false;
    const placeName = membership.place?.translations?.[0]?.name || "";
    const userName = membership.user
      ? formatPersonName(membership.user, i18n.language)
      : "";
    const userEmail = membership.user?.email || "";
    return (
      placeName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      userName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      userEmail.toLowerCase().includes(searchQuery.toLowerCase()) ||
      membership.role.toLowerCase().includes(searchQuery.toLowerCase())
    );
  });

  const columns: TableColumn<PlaceMembership>[] = [
    {
      key: "place",
      label: t("admin.place"),
      render: (membership) => membership.place?.translations?.[0]?.name || membership.placeId,
    },
    {
      key: "user",
      label: t("admin.user"),
      render: (membership) =>
        membership.user
          ? `${formatPersonName(membership.user, i18n.language)} (${membership.user.email})`
          : membership.userId,
    },
    {
      key: "role",
      label: t("admin.role"),
      render: (membership) => {
        const roleLabel = t(`admin.roles.${membership.role}`);
        const isManager = membership.role === "manager";
        return (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span>{roleLabel}</span>
            {isManager && (
              <span
                style={{
                  padding: "2px 8px",
                  borderRadius: 12,
                  background: "#fff3cd",
                  color: "#856404",
                  fontSize: 11,
                  fontWeight: 600,
                  border: "1px solid #ffc107",
                }}
              >
                {t("admin.restricted")}
              </span>
            )}
          </div>
        );
      },
    },
  ];

  const cardFields: CardField<PlaceMembership>[] = [
    { key: "place", render: (m) => m.place?.translations?.[0]?.name || m.placeId },
    { key: "user", render: (m) => (m.user ? formatPersonName(m.user, i18n.language) : m.userId) },
    {
      key: "role",
      render: (m) => {
        const roleLabel = t(`admin.roles.${m.role}`);
        const isManager = m.role === "manager";
        return (
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span>{roleLabel}</span>
            {isManager && (
              <span
                style={{
                  padding: "2px 8px",
                  borderRadius: 12,
                  background: "#fff3cd",
                  color: "#856404",
                  fontSize: 11,
                  fontWeight: 600,
                  border: "1px solid #ffc107",
                }}
              >
                {t("admin.restricted")}
              </span>
            )}
          </div>
        );
      },
    },
  ];

  // Access: ProtectedRoute (ROLE_ADMIN + considerSiteRole) — superadmin / admin / siteadmin.
  // Place options are always loaded for selectedSiteId (régió); empty/"none" remains selectable.

  return (
    <div className="admin-page-content">
      <AdminPageHeader
        title={t("admin.placeMemberships")}
        newButtonLabel={t("admin.forms.newPlaceMembership")}
        onNewClick={() => setIsCreating(true)}
        showNewButton={!isCreating && !editingId && !!selectedSiteId}
        isCreatingOrEditing={formActive}
        onSave={() => (editingId ? handleUpdate(editingId) : handleCreate())}
        saveDisabled={saveDisabled}
        onCancel={() => {
          setIsCreating(false);
          setEditingId(null);
          resetForm();
          // Back button will handle navigation
        }}
        saveLabel={editingId ? t("common.update") : t("common.create")}
      />

      {!selectedSiteId && (
        <div
          style={{
            padding: 16,
            background: "#fff3cd",
            color: "#856404",
            borderRadius: 8,
            marginBottom: 24,
          }}
        >
          {t("admin.selectSiteFirst")}
        </div>
      )}

      {error && (
        <div
          style={{
            padding: 16,
            background: "#f8d7da",
            color: "#721c24",
            borderRadius: 8,
            marginBottom: 24,
          }}
        >
          {error}
        </div>
      )}

      {(isCreating || editingId) && (
        <div
          className="admin-form-shell"
          style={{
            padding: "clamp(24px, 5vw, 32px)",
            background: "white",
            borderRadius: 16,
            marginBottom: 32,
            boxShadow: "0 8px 24px rgba(15, 23, 42, 0.08)",
          }}
        >
          <h2
            style={{
              marginBottom: 24,
              color: "var(--admin-primary)",
              fontSize: "clamp(20px, 5vw, 24px)",
              fontWeight: 700,
            }}
          >
            {editingId ? t("admin.forms.editPlaceMembership") : t("admin.forms.newPlaceMembership")}
          </h2>

          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <AdminAutocomplete
              label={t("admin.place")}
              required
              value={formData.placeId}
              options={(Array.isArray(places) ? places : []).map((place: { id: string; name?: string }) => ({
                value: place.id,
                label: place.name || place.id,
              }))}
              placeholder={t("admin.selectPlace")}
              clearOptionLabel={t("admin.selectPlace")}
              disabled={!!editingId}
              error={formErrors.placeId}
              onChange={(placeId) => setFormData({ ...formData, placeId })}
            />

            <AdminAutocomplete
              label={t("admin.user")}
              required
              value={formData.userId}
              options={users.map((user) => ({
                value: user.id,
                label: `${formatPersonName(user, i18n.language)} (${user.email})`,
              }))}
              placeholder={t("admin.selectUser")}
              clearOptionLabel={t("admin.selectUser")}
              disabled={!!editingId}
              error={formErrors.userId}
              onChange={(userId) => setFormData({ ...formData, userId })}
            />

            <AdminAutocomplete
              label={t("admin.role")}
              required
              value={formData.role}
              options={[
                { value: "editor", label: t("admin.roles.editor") },
                { value: "manager", label: t("admin.roles.manager") },
                ...(isSuperadmin ||
                currentUser?.role === "admin" ||
                currentUserPlaceRole === "owner"
                  ? [{ value: "owner", label: t("admin.roles.owner") }]
                  : []),
              ]}
              error={formErrors.role}
              hint={[
                t("admin.roleDescriptions.owner"),
                t("admin.roleDescriptions.manager"),
                t("admin.roleDescriptions.editor"),
              ].join("\n")}
              onChange={(raw) => {
                const newRole = raw as "owner" | "manager" | "editor";
                if (
                  newRole === "owner" &&
                  currentUserPlaceRole === "manager" &&
                  !isSuperadmin &&
                  currentUser?.role !== "admin"
                ) {
                  return;
                }
                setFormData({ ...formData, role: newRole });
              }}
            />
          </div>
        </div>
      )}

      {!isCreating && !editingId && (
        <>
          <div style={{ marginBottom: 16 }}>
            <AdminHierarchyFilters
              idPrefix="place-memberships-filter"
              requireSite
              allowClearSite={canPickRegion}
              showSite={canPickRegion}
              siteId={hierarchy.siteId}
              townId={hierarchy.townId}
              placeId={hierarchy.placeId}
              onSiteChange={canPickRegion ? hierarchy.setSiteId : undefined}
              onTownChange={hierarchy.setTownId}
              onPlaceChange={hierarchy.setPlaceId}
              siteOptions={hierarchy.siteOptions}
              townOptions={hierarchy.townOptions}
              placeOptions={hierarchy.placeOptions}
              onClear={() => {
                hierarchy.clearFilters();
                setSearchQuery("");
              }}
              clearDisabled={!hierarchy.filtersActive && !searchQuery.trim()}
            />
          </div>
          <AdminResponsiveTable<PlaceMembership>
            data={filteredMemberships}
            getItemId={(membership) => membership.id}
            searchQuery={searchQuery}
            searchPlaceholder={t("admin.searchPlaceholders.placeMemberships")}
            onSearchChange={setSearchQuery}
            isLoading={isLoading}
            filterFn={(membership, query) => {
              const lowerQuery = query.toLowerCase();
              const placeName = membership.place?.translations?.[0]?.name || "";
              const userName = membership.user
                ? formatPersonName(membership.user, i18n.language)
                : "";
              const userEmail = membership.user?.email || "";
              return (
                placeName.toLowerCase().includes(lowerQuery) ||
                userName.toLowerCase().includes(lowerQuery) ||
                userEmail.toLowerCase().includes(lowerQuery) ||
                membership.role.toLowerCase().includes(lowerQuery)
              );
            }}
            columns={columns}
            cardTitle={(membership) =>
              `${membership.place?.translations?.[0]?.name || membership.placeId} - ${membership.user ? formatPersonName(membership.user, i18n.language) : membership.userId}`
            }
            cardFields={cardFields}
            onEdit={startEdit}
            onDelete={(membership) => handleDelete(membership.id)}
          />
        </>
      )}
    </div>
  );
}
