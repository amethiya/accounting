import { z } from 'zod';
/** A permission key that actually exists in the seeded matrix. */
export declare const permissionKeySchema: z.ZodEffects<z.ZodString, "reports.export" | "accounting.view" | "reports.view" | "company.create" | "company.view" | "company.print" | "company.edit" | "company.delete" | "company.approve" | "company.export" | "company.share" | "sales.create" | "sales.view" | "sales.print" | "sales.edit" | "sales.delete" | "sales.approve" | "sales.export" | "sales.share" | "purchase.create" | "purchase.view" | "purchase.print" | "purchase.edit" | "purchase.delete" | "purchase.approve" | "purchase.export" | "purchase.share" | "inventory.create" | "inventory.view" | "inventory.print" | "inventory.edit" | "inventory.delete" | "inventory.approve" | "inventory.export" | "inventory.share" | "banking.create" | "banking.view" | "banking.print" | "banking.edit" | "banking.delete" | "banking.approve" | "banking.export" | "banking.share" | "statement.create" | "statement.view" | "statement.print" | "statement.edit" | "statement.delete" | "statement.approve" | "statement.export" | "statement.share" | "expenses.create" | "expenses.view" | "expenses.print" | "expenses.edit" | "expenses.delete" | "expenses.approve" | "expenses.export" | "expenses.share" | "gst.create" | "gst.view" | "gst.print" | "gst.edit" | "gst.delete" | "gst.approve" | "gst.export" | "gst.share" | "users.create" | "users.view" | "users.print" | "users.edit" | "users.delete" | "users.approve" | "users.export" | "users.share" | "roles.create" | "roles.view" | "roles.print" | "roles.edit" | "roles.delete" | "roles.approve" | "roles.export" | "roles.share" | "accounting.create" | "accounting.print" | "accounting.edit" | "accounting.delete" | "accounting.approve" | "accounting.export" | "accounting.share" | "masters.create" | "masters.view" | "masters.print" | "masters.edit" | "masters.delete" | "masters.approve" | "masters.export" | "masters.share" | "einvoice.create" | "einvoice.view" | "einvoice.print" | "einvoice.edit" | "einvoice.delete" | "einvoice.approve" | "einvoice.export" | "einvoice.share" | "ewaybill.create" | "ewaybill.view" | "ewaybill.print" | "ewaybill.edit" | "ewaybill.delete" | "ewaybill.approve" | "ewaybill.export" | "ewaybill.share" | "reports.create" | "reports.print" | "reports.edit" | "reports.delete" | "reports.approve" | "reports.share" | "tasks.create" | "tasks.view" | "tasks.print" | "tasks.edit" | "tasks.delete" | "tasks.approve" | "tasks.export" | "tasks.share" | "imports.create" | "imports.view" | "imports.print" | "imports.edit" | "imports.delete" | "imports.approve" | "imports.export" | "imports.share" | "exports.create" | "exports.view" | "exports.print" | "exports.edit" | "exports.delete" | "exports.approve" | "exports.export" | "exports.share" | "plans.create" | "plans.view" | "plans.print" | "plans.edit" | "plans.delete" | "plans.approve" | "plans.export" | "plans.share" | "branding.create" | "branding.view" | "branding.print" | "branding.edit" | "branding.delete" | "branding.approve" | "branding.export" | "branding.share" | "audit.create" | "audit.view" | "audit.print" | "audit.edit" | "audit.delete" | "audit.approve" | "audit.export" | "audit.share" | "settings.create" | "settings.view" | "settings.print" | "settings.edit" | "settings.delete" | "settings.approve" | "settings.export" | "settings.share", string>;
export declare const scopeTypeSchema: z.ZodEnum<["platform", "partner", "ca_firm", "company"]>;
export declare const permissionResponseSchema: z.ZodObject<{
    id: z.ZodString;
    key: z.ZodString;
    module: z.ZodString;
    action: z.ZodString;
    description: z.ZodNullable<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    key: string;
    id: string;
    description: string | null;
    module: string;
    action: string;
}, {
    key: string;
    id: string;
    description: string | null;
    module: string;
    action: string;
}>;
export type PermissionResponse = z.infer<typeof permissionResponseSchema>;
export declare const roleResponseSchema: z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    slug: z.ZodString;
    scopeType: z.ZodEnum<["platform", "partner", "ca_firm", "company"]>;
    isSystem: z.ZodBoolean;
    partnerId: z.ZodNullable<z.ZodString>;
    description: z.ZodNullable<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    id: string;
    description: string | null;
    name: string;
    slug: string;
    partnerId: string | null;
    isSystem: boolean;
    scopeType: "company" | "partner" | "platform" | "ca_firm";
}, {
    id: string;
    description: string | null;
    name: string;
    slug: string;
    partnerId: string | null;
    isSystem: boolean;
    scopeType: "company" | "partner" | "platform" | "ca_firm";
}>;
export type RoleResponse = z.infer<typeof roleResponseSchema>;
export declare const roleWithPermissionsResponseSchema: z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    slug: z.ZodString;
    scopeType: z.ZodEnum<["platform", "partner", "ca_firm", "company"]>;
    isSystem: z.ZodBoolean;
    partnerId: z.ZodNullable<z.ZodString>;
    description: z.ZodNullable<z.ZodString>;
} & {
    permissions: z.ZodArray<z.ZodEffects<z.ZodString, "reports.export" | "accounting.view" | "reports.view" | "company.create" | "company.view" | "company.print" | "company.edit" | "company.delete" | "company.approve" | "company.export" | "company.share" | "sales.create" | "sales.view" | "sales.print" | "sales.edit" | "sales.delete" | "sales.approve" | "sales.export" | "sales.share" | "purchase.create" | "purchase.view" | "purchase.print" | "purchase.edit" | "purchase.delete" | "purchase.approve" | "purchase.export" | "purchase.share" | "inventory.create" | "inventory.view" | "inventory.print" | "inventory.edit" | "inventory.delete" | "inventory.approve" | "inventory.export" | "inventory.share" | "banking.create" | "banking.view" | "banking.print" | "banking.edit" | "banking.delete" | "banking.approve" | "banking.export" | "banking.share" | "statement.create" | "statement.view" | "statement.print" | "statement.edit" | "statement.delete" | "statement.approve" | "statement.export" | "statement.share" | "expenses.create" | "expenses.view" | "expenses.print" | "expenses.edit" | "expenses.delete" | "expenses.approve" | "expenses.export" | "expenses.share" | "gst.create" | "gst.view" | "gst.print" | "gst.edit" | "gst.delete" | "gst.approve" | "gst.export" | "gst.share" | "users.create" | "users.view" | "users.print" | "users.edit" | "users.delete" | "users.approve" | "users.export" | "users.share" | "roles.create" | "roles.view" | "roles.print" | "roles.edit" | "roles.delete" | "roles.approve" | "roles.export" | "roles.share" | "accounting.create" | "accounting.print" | "accounting.edit" | "accounting.delete" | "accounting.approve" | "accounting.export" | "accounting.share" | "masters.create" | "masters.view" | "masters.print" | "masters.edit" | "masters.delete" | "masters.approve" | "masters.export" | "masters.share" | "einvoice.create" | "einvoice.view" | "einvoice.print" | "einvoice.edit" | "einvoice.delete" | "einvoice.approve" | "einvoice.export" | "einvoice.share" | "ewaybill.create" | "ewaybill.view" | "ewaybill.print" | "ewaybill.edit" | "ewaybill.delete" | "ewaybill.approve" | "ewaybill.export" | "ewaybill.share" | "reports.create" | "reports.print" | "reports.edit" | "reports.delete" | "reports.approve" | "reports.share" | "tasks.create" | "tasks.view" | "tasks.print" | "tasks.edit" | "tasks.delete" | "tasks.approve" | "tasks.export" | "tasks.share" | "imports.create" | "imports.view" | "imports.print" | "imports.edit" | "imports.delete" | "imports.approve" | "imports.export" | "imports.share" | "exports.create" | "exports.view" | "exports.print" | "exports.edit" | "exports.delete" | "exports.approve" | "exports.export" | "exports.share" | "plans.create" | "plans.view" | "plans.print" | "plans.edit" | "plans.delete" | "plans.approve" | "plans.export" | "plans.share" | "branding.create" | "branding.view" | "branding.print" | "branding.edit" | "branding.delete" | "branding.approve" | "branding.export" | "branding.share" | "audit.create" | "audit.view" | "audit.print" | "audit.edit" | "audit.delete" | "audit.approve" | "audit.export" | "audit.share" | "settings.create" | "settings.view" | "settings.print" | "settings.edit" | "settings.delete" | "settings.approve" | "settings.export" | "settings.share", string>, "many">;
}, "strip", z.ZodTypeAny, {
    id: string;
    description: string | null;
    name: string;
    slug: string;
    partnerId: string | null;
    isSystem: boolean;
    scopeType: "company" | "partner" | "platform" | "ca_firm";
    permissions: ("reports.export" | "accounting.view" | "reports.view" | "company.create" | "company.view" | "company.print" | "company.edit" | "company.delete" | "company.approve" | "company.export" | "company.share" | "sales.create" | "sales.view" | "sales.print" | "sales.edit" | "sales.delete" | "sales.approve" | "sales.export" | "sales.share" | "purchase.create" | "purchase.view" | "purchase.print" | "purchase.edit" | "purchase.delete" | "purchase.approve" | "purchase.export" | "purchase.share" | "inventory.create" | "inventory.view" | "inventory.print" | "inventory.edit" | "inventory.delete" | "inventory.approve" | "inventory.export" | "inventory.share" | "banking.create" | "banking.view" | "banking.print" | "banking.edit" | "banking.delete" | "banking.approve" | "banking.export" | "banking.share" | "statement.create" | "statement.view" | "statement.print" | "statement.edit" | "statement.delete" | "statement.approve" | "statement.export" | "statement.share" | "expenses.create" | "expenses.view" | "expenses.print" | "expenses.edit" | "expenses.delete" | "expenses.approve" | "expenses.export" | "expenses.share" | "gst.create" | "gst.view" | "gst.print" | "gst.edit" | "gst.delete" | "gst.approve" | "gst.export" | "gst.share" | "users.create" | "users.view" | "users.print" | "users.edit" | "users.delete" | "users.approve" | "users.export" | "users.share" | "roles.create" | "roles.view" | "roles.print" | "roles.edit" | "roles.delete" | "roles.approve" | "roles.export" | "roles.share" | "accounting.create" | "accounting.print" | "accounting.edit" | "accounting.delete" | "accounting.approve" | "accounting.export" | "accounting.share" | "masters.create" | "masters.view" | "masters.print" | "masters.edit" | "masters.delete" | "masters.approve" | "masters.export" | "masters.share" | "einvoice.create" | "einvoice.view" | "einvoice.print" | "einvoice.edit" | "einvoice.delete" | "einvoice.approve" | "einvoice.export" | "einvoice.share" | "ewaybill.create" | "ewaybill.view" | "ewaybill.print" | "ewaybill.edit" | "ewaybill.delete" | "ewaybill.approve" | "ewaybill.export" | "ewaybill.share" | "reports.create" | "reports.print" | "reports.edit" | "reports.delete" | "reports.approve" | "reports.share" | "tasks.create" | "tasks.view" | "tasks.print" | "tasks.edit" | "tasks.delete" | "tasks.approve" | "tasks.export" | "tasks.share" | "imports.create" | "imports.view" | "imports.print" | "imports.edit" | "imports.delete" | "imports.approve" | "imports.export" | "imports.share" | "exports.create" | "exports.view" | "exports.print" | "exports.edit" | "exports.delete" | "exports.approve" | "exports.export" | "exports.share" | "plans.create" | "plans.view" | "plans.print" | "plans.edit" | "plans.delete" | "plans.approve" | "plans.export" | "plans.share" | "branding.create" | "branding.view" | "branding.print" | "branding.edit" | "branding.delete" | "branding.approve" | "branding.export" | "branding.share" | "audit.create" | "audit.view" | "audit.print" | "audit.edit" | "audit.delete" | "audit.approve" | "audit.export" | "audit.share" | "settings.create" | "settings.view" | "settings.print" | "settings.edit" | "settings.delete" | "settings.approve" | "settings.export" | "settings.share")[];
}, {
    id: string;
    description: string | null;
    name: string;
    slug: string;
    partnerId: string | null;
    isSystem: boolean;
    scopeType: "company" | "partner" | "platform" | "ca_firm";
    permissions: string[];
}>;
export type RoleWithPermissionsResponse = z.infer<typeof roleWithPermissionsResponseSchema>;
export declare const assignmentResponseSchema: z.ZodObject<{
    id: z.ZodString;
    userId: z.ZodString;
    roleId: z.ZodString;
    scopeType: z.ZodEnum<["platform", "partner", "ca_firm", "company"]>;
    scopeId: z.ZodNullable<z.ZodString>;
    createdAt: z.ZodDate;
}, "strip", z.ZodTypeAny, {
    id: string;
    createdAt: Date;
    userId: string;
    scopeType: "company" | "partner" | "platform" | "ca_firm";
    scopeId: string | null;
    roleId: string;
}, {
    id: string;
    createdAt: Date;
    userId: string;
    scopeType: "company" | "partner" | "platform" | "ca_firm";
    scopeId: string | null;
    roleId: string;
}>;
export type AssignmentResponse = z.infer<typeof assignmentResponseSchema>;
export declare const effectivePermissionsResponseSchema: z.ZodObject<{
    userId: z.ZodString;
    scopeType: z.ZodEnum<["platform", "partner", "ca_firm", "company"]>;
    scopeId: z.ZodNullable<z.ZodString>;
    permissions: z.ZodArray<z.ZodEffects<z.ZodString, "reports.export" | "accounting.view" | "reports.view" | "company.create" | "company.view" | "company.print" | "company.edit" | "company.delete" | "company.approve" | "company.export" | "company.share" | "sales.create" | "sales.view" | "sales.print" | "sales.edit" | "sales.delete" | "sales.approve" | "sales.export" | "sales.share" | "purchase.create" | "purchase.view" | "purchase.print" | "purchase.edit" | "purchase.delete" | "purchase.approve" | "purchase.export" | "purchase.share" | "inventory.create" | "inventory.view" | "inventory.print" | "inventory.edit" | "inventory.delete" | "inventory.approve" | "inventory.export" | "inventory.share" | "banking.create" | "banking.view" | "banking.print" | "banking.edit" | "banking.delete" | "banking.approve" | "banking.export" | "banking.share" | "statement.create" | "statement.view" | "statement.print" | "statement.edit" | "statement.delete" | "statement.approve" | "statement.export" | "statement.share" | "expenses.create" | "expenses.view" | "expenses.print" | "expenses.edit" | "expenses.delete" | "expenses.approve" | "expenses.export" | "expenses.share" | "gst.create" | "gst.view" | "gst.print" | "gst.edit" | "gst.delete" | "gst.approve" | "gst.export" | "gst.share" | "users.create" | "users.view" | "users.print" | "users.edit" | "users.delete" | "users.approve" | "users.export" | "users.share" | "roles.create" | "roles.view" | "roles.print" | "roles.edit" | "roles.delete" | "roles.approve" | "roles.export" | "roles.share" | "accounting.create" | "accounting.print" | "accounting.edit" | "accounting.delete" | "accounting.approve" | "accounting.export" | "accounting.share" | "masters.create" | "masters.view" | "masters.print" | "masters.edit" | "masters.delete" | "masters.approve" | "masters.export" | "masters.share" | "einvoice.create" | "einvoice.view" | "einvoice.print" | "einvoice.edit" | "einvoice.delete" | "einvoice.approve" | "einvoice.export" | "einvoice.share" | "ewaybill.create" | "ewaybill.view" | "ewaybill.print" | "ewaybill.edit" | "ewaybill.delete" | "ewaybill.approve" | "ewaybill.export" | "ewaybill.share" | "reports.create" | "reports.print" | "reports.edit" | "reports.delete" | "reports.approve" | "reports.share" | "tasks.create" | "tasks.view" | "tasks.print" | "tasks.edit" | "tasks.delete" | "tasks.approve" | "tasks.export" | "tasks.share" | "imports.create" | "imports.view" | "imports.print" | "imports.edit" | "imports.delete" | "imports.approve" | "imports.export" | "imports.share" | "exports.create" | "exports.view" | "exports.print" | "exports.edit" | "exports.delete" | "exports.approve" | "exports.export" | "exports.share" | "plans.create" | "plans.view" | "plans.print" | "plans.edit" | "plans.delete" | "plans.approve" | "plans.export" | "plans.share" | "branding.create" | "branding.view" | "branding.print" | "branding.edit" | "branding.delete" | "branding.approve" | "branding.export" | "branding.share" | "audit.create" | "audit.view" | "audit.print" | "audit.edit" | "audit.delete" | "audit.approve" | "audit.export" | "audit.share" | "settings.create" | "settings.view" | "settings.print" | "settings.edit" | "settings.delete" | "settings.approve" | "settings.export" | "settings.share", string>, "many">;
}, "strip", z.ZodTypeAny, {
    userId: string;
    scopeType: "company" | "partner" | "platform" | "ca_firm";
    scopeId: string | null;
    permissions: ("reports.export" | "accounting.view" | "reports.view" | "company.create" | "company.view" | "company.print" | "company.edit" | "company.delete" | "company.approve" | "company.export" | "company.share" | "sales.create" | "sales.view" | "sales.print" | "sales.edit" | "sales.delete" | "sales.approve" | "sales.export" | "sales.share" | "purchase.create" | "purchase.view" | "purchase.print" | "purchase.edit" | "purchase.delete" | "purchase.approve" | "purchase.export" | "purchase.share" | "inventory.create" | "inventory.view" | "inventory.print" | "inventory.edit" | "inventory.delete" | "inventory.approve" | "inventory.export" | "inventory.share" | "banking.create" | "banking.view" | "banking.print" | "banking.edit" | "banking.delete" | "banking.approve" | "banking.export" | "banking.share" | "statement.create" | "statement.view" | "statement.print" | "statement.edit" | "statement.delete" | "statement.approve" | "statement.export" | "statement.share" | "expenses.create" | "expenses.view" | "expenses.print" | "expenses.edit" | "expenses.delete" | "expenses.approve" | "expenses.export" | "expenses.share" | "gst.create" | "gst.view" | "gst.print" | "gst.edit" | "gst.delete" | "gst.approve" | "gst.export" | "gst.share" | "users.create" | "users.view" | "users.print" | "users.edit" | "users.delete" | "users.approve" | "users.export" | "users.share" | "roles.create" | "roles.view" | "roles.print" | "roles.edit" | "roles.delete" | "roles.approve" | "roles.export" | "roles.share" | "accounting.create" | "accounting.print" | "accounting.edit" | "accounting.delete" | "accounting.approve" | "accounting.export" | "accounting.share" | "masters.create" | "masters.view" | "masters.print" | "masters.edit" | "masters.delete" | "masters.approve" | "masters.export" | "masters.share" | "einvoice.create" | "einvoice.view" | "einvoice.print" | "einvoice.edit" | "einvoice.delete" | "einvoice.approve" | "einvoice.export" | "einvoice.share" | "ewaybill.create" | "ewaybill.view" | "ewaybill.print" | "ewaybill.edit" | "ewaybill.delete" | "ewaybill.approve" | "ewaybill.export" | "ewaybill.share" | "reports.create" | "reports.print" | "reports.edit" | "reports.delete" | "reports.approve" | "reports.share" | "tasks.create" | "tasks.view" | "tasks.print" | "tasks.edit" | "tasks.delete" | "tasks.approve" | "tasks.export" | "tasks.share" | "imports.create" | "imports.view" | "imports.print" | "imports.edit" | "imports.delete" | "imports.approve" | "imports.export" | "imports.share" | "exports.create" | "exports.view" | "exports.print" | "exports.edit" | "exports.delete" | "exports.approve" | "exports.export" | "exports.share" | "plans.create" | "plans.view" | "plans.print" | "plans.edit" | "plans.delete" | "plans.approve" | "plans.export" | "plans.share" | "branding.create" | "branding.view" | "branding.print" | "branding.edit" | "branding.delete" | "branding.approve" | "branding.export" | "branding.share" | "audit.create" | "audit.view" | "audit.print" | "audit.edit" | "audit.delete" | "audit.approve" | "audit.export" | "audit.share" | "settings.create" | "settings.view" | "settings.print" | "settings.edit" | "settings.delete" | "settings.approve" | "settings.export" | "settings.share")[];
}, {
    userId: string;
    scopeType: "company" | "partner" | "platform" | "ca_firm";
    scopeId: string | null;
    permissions: string[];
}>;
export type EffectivePermissionsResponse = z.infer<typeof effectivePermissionsResponseSchema>;
export declare const roleParamsSchema: z.ZodObject<{
    roleId: z.ZodString;
}, "strip", z.ZodTypeAny, {
    roleId: string;
}, {
    roleId: string;
}>;
export type RoleParams = z.infer<typeof roleParamsSchema>;
export declare const userParamsSchema: z.ZodObject<{
    userId: z.ZodString;
}, "strip", z.ZodTypeAny, {
    userId: string;
}, {
    userId: string;
}>;
export type UserParams = z.infer<typeof userParamsSchema>;
export declare const assignmentParamsSchema: z.ZodObject<{
    userId: z.ZodString;
    assignmentId: z.ZodString;
}, "strip", z.ZodTypeAny, {
    userId: string;
    assignmentId: string;
}, {
    userId: string;
    assignmentId: string;
}>;
export type AssignmentParams = z.infer<typeof assignmentParamsSchema>;
export declare const updateRolePermissionsBodySchema: z.ZodObject<{
    permissionKeys: z.ZodArray<z.ZodEffects<z.ZodString, "reports.export" | "accounting.view" | "reports.view" | "company.create" | "company.view" | "company.print" | "company.edit" | "company.delete" | "company.approve" | "company.export" | "company.share" | "sales.create" | "sales.view" | "sales.print" | "sales.edit" | "sales.delete" | "sales.approve" | "sales.export" | "sales.share" | "purchase.create" | "purchase.view" | "purchase.print" | "purchase.edit" | "purchase.delete" | "purchase.approve" | "purchase.export" | "purchase.share" | "inventory.create" | "inventory.view" | "inventory.print" | "inventory.edit" | "inventory.delete" | "inventory.approve" | "inventory.export" | "inventory.share" | "banking.create" | "banking.view" | "banking.print" | "banking.edit" | "banking.delete" | "banking.approve" | "banking.export" | "banking.share" | "statement.create" | "statement.view" | "statement.print" | "statement.edit" | "statement.delete" | "statement.approve" | "statement.export" | "statement.share" | "expenses.create" | "expenses.view" | "expenses.print" | "expenses.edit" | "expenses.delete" | "expenses.approve" | "expenses.export" | "expenses.share" | "gst.create" | "gst.view" | "gst.print" | "gst.edit" | "gst.delete" | "gst.approve" | "gst.export" | "gst.share" | "users.create" | "users.view" | "users.print" | "users.edit" | "users.delete" | "users.approve" | "users.export" | "users.share" | "roles.create" | "roles.view" | "roles.print" | "roles.edit" | "roles.delete" | "roles.approve" | "roles.export" | "roles.share" | "accounting.create" | "accounting.print" | "accounting.edit" | "accounting.delete" | "accounting.approve" | "accounting.export" | "accounting.share" | "masters.create" | "masters.view" | "masters.print" | "masters.edit" | "masters.delete" | "masters.approve" | "masters.export" | "masters.share" | "einvoice.create" | "einvoice.view" | "einvoice.print" | "einvoice.edit" | "einvoice.delete" | "einvoice.approve" | "einvoice.export" | "einvoice.share" | "ewaybill.create" | "ewaybill.view" | "ewaybill.print" | "ewaybill.edit" | "ewaybill.delete" | "ewaybill.approve" | "ewaybill.export" | "ewaybill.share" | "reports.create" | "reports.print" | "reports.edit" | "reports.delete" | "reports.approve" | "reports.share" | "tasks.create" | "tasks.view" | "tasks.print" | "tasks.edit" | "tasks.delete" | "tasks.approve" | "tasks.export" | "tasks.share" | "imports.create" | "imports.view" | "imports.print" | "imports.edit" | "imports.delete" | "imports.approve" | "imports.export" | "imports.share" | "exports.create" | "exports.view" | "exports.print" | "exports.edit" | "exports.delete" | "exports.approve" | "exports.export" | "exports.share" | "plans.create" | "plans.view" | "plans.print" | "plans.edit" | "plans.delete" | "plans.approve" | "plans.export" | "plans.share" | "branding.create" | "branding.view" | "branding.print" | "branding.edit" | "branding.delete" | "branding.approve" | "branding.export" | "branding.share" | "audit.create" | "audit.view" | "audit.print" | "audit.edit" | "audit.delete" | "audit.approve" | "audit.export" | "audit.share" | "settings.create" | "settings.view" | "settings.print" | "settings.edit" | "settings.delete" | "settings.approve" | "settings.export" | "settings.share", string>, "many">;
}, "strip", z.ZodTypeAny, {
    permissionKeys: ("reports.export" | "accounting.view" | "reports.view" | "company.create" | "company.view" | "company.print" | "company.edit" | "company.delete" | "company.approve" | "company.export" | "company.share" | "sales.create" | "sales.view" | "sales.print" | "sales.edit" | "sales.delete" | "sales.approve" | "sales.export" | "sales.share" | "purchase.create" | "purchase.view" | "purchase.print" | "purchase.edit" | "purchase.delete" | "purchase.approve" | "purchase.export" | "purchase.share" | "inventory.create" | "inventory.view" | "inventory.print" | "inventory.edit" | "inventory.delete" | "inventory.approve" | "inventory.export" | "inventory.share" | "banking.create" | "banking.view" | "banking.print" | "banking.edit" | "banking.delete" | "banking.approve" | "banking.export" | "banking.share" | "statement.create" | "statement.view" | "statement.print" | "statement.edit" | "statement.delete" | "statement.approve" | "statement.export" | "statement.share" | "expenses.create" | "expenses.view" | "expenses.print" | "expenses.edit" | "expenses.delete" | "expenses.approve" | "expenses.export" | "expenses.share" | "gst.create" | "gst.view" | "gst.print" | "gst.edit" | "gst.delete" | "gst.approve" | "gst.export" | "gst.share" | "users.create" | "users.view" | "users.print" | "users.edit" | "users.delete" | "users.approve" | "users.export" | "users.share" | "roles.create" | "roles.view" | "roles.print" | "roles.edit" | "roles.delete" | "roles.approve" | "roles.export" | "roles.share" | "accounting.create" | "accounting.print" | "accounting.edit" | "accounting.delete" | "accounting.approve" | "accounting.export" | "accounting.share" | "masters.create" | "masters.view" | "masters.print" | "masters.edit" | "masters.delete" | "masters.approve" | "masters.export" | "masters.share" | "einvoice.create" | "einvoice.view" | "einvoice.print" | "einvoice.edit" | "einvoice.delete" | "einvoice.approve" | "einvoice.export" | "einvoice.share" | "ewaybill.create" | "ewaybill.view" | "ewaybill.print" | "ewaybill.edit" | "ewaybill.delete" | "ewaybill.approve" | "ewaybill.export" | "ewaybill.share" | "reports.create" | "reports.print" | "reports.edit" | "reports.delete" | "reports.approve" | "reports.share" | "tasks.create" | "tasks.view" | "tasks.print" | "tasks.edit" | "tasks.delete" | "tasks.approve" | "tasks.export" | "tasks.share" | "imports.create" | "imports.view" | "imports.print" | "imports.edit" | "imports.delete" | "imports.approve" | "imports.export" | "imports.share" | "exports.create" | "exports.view" | "exports.print" | "exports.edit" | "exports.delete" | "exports.approve" | "exports.export" | "exports.share" | "plans.create" | "plans.view" | "plans.print" | "plans.edit" | "plans.delete" | "plans.approve" | "plans.export" | "plans.share" | "branding.create" | "branding.view" | "branding.print" | "branding.edit" | "branding.delete" | "branding.approve" | "branding.export" | "branding.share" | "audit.create" | "audit.view" | "audit.print" | "audit.edit" | "audit.delete" | "audit.approve" | "audit.export" | "audit.share" | "settings.create" | "settings.view" | "settings.print" | "settings.edit" | "settings.delete" | "settings.approve" | "settings.export" | "settings.share")[];
}, {
    permissionKeys: string[];
}>;
export type UpdateRolePermissionsBody = z.infer<typeof updateRolePermissionsBodySchema>;
export declare const assignRoleBodySchema: z.ZodEffects<z.ZodObject<{
    roleId: z.ZodString;
    scopeType: z.ZodEnum<["platform", "partner", "ca_firm", "company"]>;
    scopeId: z.ZodOptional<z.ZodNullable<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    scopeType: "company" | "partner" | "platform" | "ca_firm";
    roleId: string;
    scopeId?: string | null | undefined;
}, {
    scopeType: "company" | "partner" | "platform" | "ca_firm";
    roleId: string;
    scopeId?: string | null | undefined;
}>, {
    scopeType: "company" | "partner" | "platform" | "ca_firm";
    roleId: string;
    scopeId?: string | null | undefined;
}, {
    scopeType: "company" | "partner" | "platform" | "ca_firm";
    roleId: string;
    scopeId?: string | null | undefined;
}>;
export type AssignRoleBody = z.infer<typeof assignRoleBodySchema>;
export declare const effectivePermissionsQuerySchema: z.ZodEffects<z.ZodObject<{
    scopeType: z.ZodEnum<["platform", "partner", "ca_firm", "company"]>;
    scopeId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    scopeType: "company" | "partner" | "platform" | "ca_firm";
    scopeId?: string | undefined;
}, {
    scopeType: "company" | "partner" | "platform" | "ca_firm";
    scopeId?: string | undefined;
}>, {
    scopeType: "company" | "partner" | "platform" | "ca_firm";
    scopeId?: string | undefined;
}, {
    scopeType: "company" | "partner" | "platform" | "ca_firm";
    scopeId?: string | undefined;
}>;
export type EffectivePermissionsQuery = z.infer<typeof effectivePermissionsQuerySchema>;
