import { z } from 'zod';
export declare const companyResponse: z.ZodObject<{
    status: z.ZodEnum<["active", "suspended", "closed"]>;
    createdAt: z.ZodString;
    updatedAt: z.ZodString;
    addressLine1: z.ZodNullable<z.ZodString>;
    addressLine2: z.ZodNullable<z.ZodString>;
    city: z.ZodNullable<z.ZodString>;
    pincode: z.ZodNullable<z.ZodString>;
    phone: z.ZodNullable<z.ZodString>;
    email: z.ZodNullable<z.ZodString>;
    currency: z.ZodLiteral<"INR">;
    entityType: z.ZodNullable<z.ZodEnum<["proprietorship", "partnership", "llp", "private_limited", "public_limited"]>>;
    id: z.ZodString;
    partnerId: z.ZodNullable<z.ZodString>;
    caFirmId: z.ZodNullable<z.ZodString>;
    name: z.ZodString;
    legalName: z.ZodNullable<z.ZodString>;
    gstin: z.ZodNullable<z.ZodString>;
    pan: z.ZodNullable<z.ZodString>;
    stateCode: z.ZodNullable<z.ZodString>;
    financialYearStartMonth: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    status: "active" | "closed" | "suspended";
    email: string | null;
    id: string;
    name: string;
    gstin: string | null;
    updatedAt: string;
    createdAt: string;
    currency: "INR";
    financialYearStartMonth: number;
    partnerId: string | null;
    phone: string | null;
    legalName: string | null;
    pan: string | null;
    stateCode: string | null;
    addressLine1: string | null;
    addressLine2: string | null;
    city: string | null;
    pincode: string | null;
    entityType: "proprietorship" | "partnership" | "llp" | "private_limited" | "public_limited" | null;
    caFirmId: string | null;
}, {
    status: "active" | "closed" | "suspended";
    email: string | null;
    id: string;
    name: string;
    gstin: string | null;
    updatedAt: string;
    createdAt: string;
    currency: "INR";
    financialYearStartMonth: number;
    partnerId: string | null;
    phone: string | null;
    legalName: string | null;
    pan: string | null;
    stateCode: string | null;
    addressLine1: string | null;
    addressLine2: string | null;
    city: string | null;
    pincode: string | null;
    entityType: "proprietorship" | "partnership" | "llp" | "private_limited" | "public_limited" | null;
    caFirmId: string | null;
}>;
export type CompanyResponse = z.infer<typeof companyResponse>;
export declare const companyListResponse: z.ZodObject<{
    data: z.ZodArray<z.ZodObject<{
        status: z.ZodEnum<["active", "suspended", "closed"]>;
        createdAt: z.ZodString;
        updatedAt: z.ZodString;
        addressLine1: z.ZodNullable<z.ZodString>;
        addressLine2: z.ZodNullable<z.ZodString>;
        city: z.ZodNullable<z.ZodString>;
        pincode: z.ZodNullable<z.ZodString>;
        phone: z.ZodNullable<z.ZodString>;
        email: z.ZodNullable<z.ZodString>;
        currency: z.ZodLiteral<"INR">;
        entityType: z.ZodNullable<z.ZodEnum<["proprietorship", "partnership", "llp", "private_limited", "public_limited"]>>;
        id: z.ZodString;
        partnerId: z.ZodNullable<z.ZodString>;
        caFirmId: z.ZodNullable<z.ZodString>;
        name: z.ZodString;
        legalName: z.ZodNullable<z.ZodString>;
        gstin: z.ZodNullable<z.ZodString>;
        pan: z.ZodNullable<z.ZodString>;
        stateCode: z.ZodNullable<z.ZodString>;
        financialYearStartMonth: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        status: "active" | "closed" | "suspended";
        email: string | null;
        id: string;
        name: string;
        gstin: string | null;
        updatedAt: string;
        createdAt: string;
        currency: "INR";
        financialYearStartMonth: number;
        partnerId: string | null;
        phone: string | null;
        legalName: string | null;
        pan: string | null;
        stateCode: string | null;
        addressLine1: string | null;
        addressLine2: string | null;
        city: string | null;
        pincode: string | null;
        entityType: "proprietorship" | "partnership" | "llp" | "private_limited" | "public_limited" | null;
        caFirmId: string | null;
    }, {
        status: "active" | "closed" | "suspended";
        email: string | null;
        id: string;
        name: string;
        gstin: string | null;
        updatedAt: string;
        createdAt: string;
        currency: "INR";
        financialYearStartMonth: number;
        partnerId: string | null;
        phone: string | null;
        legalName: string | null;
        pan: string | null;
        stateCode: string | null;
        addressLine1: string | null;
        addressLine2: string | null;
        city: string | null;
        pincode: string | null;
        entityType: "proprietorship" | "partnership" | "llp" | "private_limited" | "public_limited" | null;
        caFirmId: string | null;
    }>, "many">;
    page: z.ZodNumber;
    pageSize: z.ZodNumber;
    total: z.ZodNumber;
    totalPages: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    page: number;
    pageSize: number;
    data: {
        status: "active" | "closed" | "suspended";
        email: string | null;
        id: string;
        name: string;
        gstin: string | null;
        updatedAt: string;
        createdAt: string;
        currency: "INR";
        financialYearStartMonth: number;
        partnerId: string | null;
        phone: string | null;
        legalName: string | null;
        pan: string | null;
        stateCode: string | null;
        addressLine1: string | null;
        addressLine2: string | null;
        city: string | null;
        pincode: string | null;
        entityType: "proprietorship" | "partnership" | "llp" | "private_limited" | "public_limited" | null;
        caFirmId: string | null;
    }[];
    total: number;
    totalPages: number;
}, {
    page: number;
    pageSize: number;
    data: {
        status: "active" | "closed" | "suspended";
        email: string | null;
        id: string;
        name: string;
        gstin: string | null;
        updatedAt: string;
        createdAt: string;
        currency: "INR";
        financialYearStartMonth: number;
        partnerId: string | null;
        phone: string | null;
        legalName: string | null;
        pan: string | null;
        stateCode: string | null;
        addressLine1: string | null;
        addressLine2: string | null;
        city: string | null;
        pincode: string | null;
        entityType: "proprietorship" | "partnership" | "llp" | "private_limited" | "public_limited" | null;
        caFirmId: string | null;
    }[];
    total: number;
    totalPages: number;
}>;
/**
 * `partnerId` / `caFirmId` are accepted only for a platform-scope caller
 * creating a company on a partner's behalf; a partner-scope caller's own
 * partner is used regardless of what is sent here (tenancy.service.ts).
 * Nothing here is a company id read from the body while a header names one —
 * this is the endpoint that MINTS a company id, there is no active company
 * yet to conflict with (T-0205 AC 4).
 */
export declare const createCompanyBody: z.ZodObject<{
    name: z.ZodString;
    legalName: z.ZodOptional<z.ZodString>;
    gstin: z.ZodOptional<z.ZodString>;
    pan: z.ZodOptional<z.ZodString>;
    stateCode: z.ZodOptional<z.ZodString>;
    financialYearStartMonth: z.ZodOptional<z.ZodNumber>;
    caFirmId: z.ZodOptional<z.ZodString>;
    partnerId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    name: string;
    gstin?: string | undefined;
    financialYearStartMonth?: number | undefined;
    partnerId?: string | undefined;
    legalName?: string | undefined;
    pan?: string | undefined;
    stateCode?: string | undefined;
    caFirmId?: string | undefined;
}, {
    name: string;
    gstin?: string | undefined;
    financialYearStartMonth?: number | undefined;
    partnerId?: string | undefined;
    legalName?: string | undefined;
    pan?: string | undefined;
    stateCode?: string | undefined;
    caFirmId?: string | undefined;
}>;
export type CreateCompanyBody = z.infer<typeof createCompanyBody>;
export declare const updateCompanyBody: z.ZodObject<{
    name: z.ZodOptional<z.ZodString>;
    legalName: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    gstin: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    pan: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    stateCode: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    financialYearStartMonth: z.ZodOptional<z.ZodNumber>;
    caFirmId: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    /** The only way to retire a company — never DELETE (HANDOFF rule 10, T-0205 AC). */
    status: z.ZodOptional<z.ZodEnum<["active", "suspended", "closed"]>>;
}, "strip", z.ZodTypeAny, {
    status?: "active" | "closed" | "suspended" | undefined;
    name?: string | undefined;
    gstin?: string | null | undefined;
    financialYearStartMonth?: number | undefined;
    legalName?: string | null | undefined;
    pan?: string | null | undefined;
    stateCode?: string | null | undefined;
    caFirmId?: string | null | undefined;
}, {
    status?: "active" | "closed" | "suspended" | undefined;
    name?: string | undefined;
    gstin?: string | null | undefined;
    financialYearStartMonth?: number | undefined;
    legalName?: string | null | undefined;
    pan?: string | null | undefined;
    stateCode?: string | null | undefined;
    caFirmId?: string | null | undefined;
}>;
export type UpdateCompanyBody = z.infer<typeof updateCompanyBody>;
export declare const companyIdParams: z.ZodObject<{
    id: z.ZodString;
}, "strip", z.ZodTypeAny, {
    id: string;
}, {
    id: string;
}>;
export type CompanyIdParams = z.infer<typeof companyIdParams>;
export declare const listCompaniesQuery: z.ZodObject<{
    page: z.ZodDefault<z.ZodNumber>;
    pageSize: z.ZodDefault<z.ZodNumber>;
    search: z.ZodOptional<z.ZodString>;
    sort: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    page: number;
    pageSize: number;
    sort?: string | undefined;
    search?: string | undefined;
}, {
    sort?: string | undefined;
    page?: number | undefined;
    pageSize?: number | undefined;
    search?: string | undefined;
}>;
export declare const partnerResponse: z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    slug: z.ZodString;
    status: z.ZodEnum<["active", "suspended", "closed"]>;
    createdAt: z.ZodString;
    updatedAt: z.ZodString;
}, "strip", z.ZodTypeAny, {
    status: "active" | "closed" | "suspended";
    id: string;
    name: string;
    updatedAt: string;
    createdAt: string;
    slug: string;
}, {
    status: "active" | "closed" | "suspended";
    id: string;
    name: string;
    updatedAt: string;
    createdAt: string;
    slug: string;
}>;
export declare const partnerListResponse: z.ZodObject<{
    data: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        name: z.ZodString;
        slug: z.ZodString;
        status: z.ZodEnum<["active", "suspended", "closed"]>;
        createdAt: z.ZodString;
        updatedAt: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        status: "active" | "closed" | "suspended";
        id: string;
        name: string;
        updatedAt: string;
        createdAt: string;
        slug: string;
    }, {
        status: "active" | "closed" | "suspended";
        id: string;
        name: string;
        updatedAt: string;
        createdAt: string;
        slug: string;
    }>, "many">;
    page: z.ZodNumber;
    pageSize: z.ZodNumber;
    total: z.ZodNumber;
    totalPages: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    page: number;
    pageSize: number;
    data: {
        status: "active" | "closed" | "suspended";
        id: string;
        name: string;
        updatedAt: string;
        createdAt: string;
        slug: string;
    }[];
    total: number;
    totalPages: number;
}, {
    page: number;
    pageSize: number;
    data: {
        status: "active" | "closed" | "suspended";
        id: string;
        name: string;
        updatedAt: string;
        createdAt: string;
        slug: string;
    }[];
    total: number;
    totalPages: number;
}>;
export declare const createPartnerBody: z.ZodObject<{
    name: z.ZodString;
    slug: z.ZodString;
}, "strip", z.ZodTypeAny, {
    name: string;
    slug: string;
}, {
    name: string;
    slug: string;
}>;
export type CreatePartnerBody = z.infer<typeof createPartnerBody>;
export declare const updatePartnerBody: z.ZodObject<{
    name: z.ZodOptional<z.ZodString>;
    status: z.ZodOptional<z.ZodEnum<["active", "suspended", "closed"]>>;
}, "strip", z.ZodTypeAny, {
    status?: "active" | "closed" | "suspended" | undefined;
    name?: string | undefined;
}, {
    status?: "active" | "closed" | "suspended" | undefined;
    name?: string | undefined;
}>;
export type UpdatePartnerBody = z.infer<typeof updatePartnerBody>;
export declare const partnerIdParams: z.ZodObject<{
    id: z.ZodString;
}, "strip", z.ZodTypeAny, {
    id: string;
}, {
    id: string;
}>;
export type PartnerIdParams = z.infer<typeof partnerIdParams>;
export declare const listPartnersQuery: z.ZodObject<{
    page: z.ZodDefault<z.ZodNumber>;
    pageSize: z.ZodDefault<z.ZodNumber>;
    search: z.ZodOptional<z.ZodString>;
    sort: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    page: number;
    pageSize: number;
    sort?: string | undefined;
    search?: string | undefined;
}, {
    sort?: string | undefined;
    page?: number | undefined;
    pageSize?: number | undefined;
    search?: string | undefined;
}>;
export declare const caFirmResponse: z.ZodObject<{
    id: z.ZodString;
    partnerId: z.ZodNullable<z.ZodString>;
    name: z.ZodString;
    registrationNumber: z.ZodNullable<z.ZodString>;
    status: z.ZodEnum<["active", "suspended", "closed"]>;
    createdAt: z.ZodString;
    updatedAt: z.ZodString;
}, "strip", z.ZodTypeAny, {
    status: "active" | "closed" | "suspended";
    id: string;
    name: string;
    updatedAt: string;
    createdAt: string;
    partnerId: string | null;
    registrationNumber: string | null;
}, {
    status: "active" | "closed" | "suspended";
    id: string;
    name: string;
    updatedAt: string;
    createdAt: string;
    partnerId: string | null;
    registrationNumber: string | null;
}>;
export declare const caFirmListResponse: z.ZodObject<{
    data: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        partnerId: z.ZodNullable<z.ZodString>;
        name: z.ZodString;
        registrationNumber: z.ZodNullable<z.ZodString>;
        status: z.ZodEnum<["active", "suspended", "closed"]>;
        createdAt: z.ZodString;
        updatedAt: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        status: "active" | "closed" | "suspended";
        id: string;
        name: string;
        updatedAt: string;
        createdAt: string;
        partnerId: string | null;
        registrationNumber: string | null;
    }, {
        status: "active" | "closed" | "suspended";
        id: string;
        name: string;
        updatedAt: string;
        createdAt: string;
        partnerId: string | null;
        registrationNumber: string | null;
    }>, "many">;
    page: z.ZodNumber;
    pageSize: z.ZodNumber;
    total: z.ZodNumber;
    totalPages: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    page: number;
    pageSize: number;
    data: {
        status: "active" | "closed" | "suspended";
        id: string;
        name: string;
        updatedAt: string;
        createdAt: string;
        partnerId: string | null;
        registrationNumber: string | null;
    }[];
    total: number;
    totalPages: number;
}, {
    page: number;
    pageSize: number;
    data: {
        status: "active" | "closed" | "suspended";
        id: string;
        name: string;
        updatedAt: string;
        createdAt: string;
        partnerId: string | null;
        registrationNumber: string | null;
    }[];
    total: number;
    totalPages: number;
}>;
export declare const createCaFirmBody: z.ZodObject<{
    name: z.ZodString;
    registrationNumber: z.ZodOptional<z.ZodString>;
    partnerId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    name: string;
    partnerId?: string | undefined;
    registrationNumber?: string | undefined;
}, {
    name: string;
    partnerId?: string | undefined;
    registrationNumber?: string | undefined;
}>;
export type CreateCaFirmBody = z.infer<typeof createCaFirmBody>;
export declare const updateCaFirmBody: z.ZodObject<{
    name: z.ZodOptional<z.ZodString>;
    registrationNumber: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    status: z.ZodOptional<z.ZodEnum<["active", "suspended", "closed"]>>;
}, "strip", z.ZodTypeAny, {
    status?: "active" | "closed" | "suspended" | undefined;
    name?: string | undefined;
    registrationNumber?: string | null | undefined;
}, {
    status?: "active" | "closed" | "suspended" | undefined;
    name?: string | undefined;
    registrationNumber?: string | null | undefined;
}>;
export type UpdateCaFirmBody = z.infer<typeof updateCaFirmBody>;
export declare const caFirmIdParams: z.ZodObject<{
    id: z.ZodString;
}, "strip", z.ZodTypeAny, {
    id: string;
}, {
    id: string;
}>;
export type CaFirmIdParams = z.infer<typeof caFirmIdParams>;
export declare const listCaFirmsQuery: z.ZodObject<{
    page: z.ZodDefault<z.ZodNumber>;
    pageSize: z.ZodDefault<z.ZodNumber>;
    search: z.ZodOptional<z.ZodString>;
    sort: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    page: number;
    pageSize: number;
    sort?: string | undefined;
    search?: string | undefined;
}, {
    sort?: string | undefined;
    page?: number | undefined;
    pageSize?: number | undefined;
    search?: string | undefined;
}>;
export declare const caFirmClientResponse: z.ZodObject<{
    id: z.ZodString;
    caFirmId: z.ZodString;
    companyId: z.ZodString;
    assignedAt: z.ZodString;
}, "strip", z.ZodTypeAny, {
    id: string;
    companyId: string;
    caFirmId: string;
    assignedAt: string;
}, {
    id: string;
    companyId: string;
    caFirmId: string;
    assignedAt: string;
}>;
export declare const caFirmClientListResponse: z.ZodObject<{
    data: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        caFirmId: z.ZodString;
        companyId: z.ZodString;
        assignedAt: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        id: string;
        companyId: string;
        caFirmId: string;
        assignedAt: string;
    }, {
        id: string;
        companyId: string;
        caFirmId: string;
        assignedAt: string;
    }>, "many">;
    page: z.ZodNumber;
    pageSize: z.ZodNumber;
    total: z.ZodNumber;
    totalPages: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    page: number;
    pageSize: number;
    data: {
        id: string;
        companyId: string;
        caFirmId: string;
        assignedAt: string;
    }[];
    total: number;
    totalPages: number;
}, {
    page: number;
    pageSize: number;
    data: {
        id: string;
        companyId: string;
        caFirmId: string;
        assignedAt: string;
    }[];
    total: number;
    totalPages: number;
}>;
/** No `companyId` field — the active company always comes from `X-Company-Id` (T-0205 AC 4). */
export declare const createCaFirmClientBody: z.ZodObject<{
    caFirmId: z.ZodString;
}, "strip", z.ZodTypeAny, {
    caFirmId: string;
}, {
    caFirmId: string;
}>;
export declare const caFirmClientIdParams: z.ZodObject<{
    assignmentId: z.ZodString;
}, "strip", z.ZodTypeAny, {
    assignmentId: string;
}, {
    assignmentId: string;
}>;
