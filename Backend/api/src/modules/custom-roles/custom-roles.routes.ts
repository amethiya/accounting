import {
  caFirmRoleIdParams,
  caFirmRoleParams,
  companyRoleIdParams,
  companyRoleParams,
  createCustomRoleBody,
  partnerClientRoleParams,
  partnerClientRoles,
  partnerClientRolesBody,
  roleCatalogue,
  updateCustomRoleBody,
} from '@books/shared';

import * as controller from './custom-roles.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * M48 - custom roles. The permission key is necessary, never sufficient: the service re-checks the caller's own rights at
 * exactly that company or firm. Making and changing a role needs `feature.custom_roles` in the plan; looking and deleting do
 * not, so nobody is stuck with a role after a change of plan.
 */
export const customRolesRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['roles'];
  const requiredFeature = 'feature.custom_roles' as const;
  const response = { 200: roleCatalogue };

  for (const family of [
    { prefix: '/companies/:id', params: companyRoleParams, idParams: companyRoleIdParams },
    { prefix: '/ca-firms/:firmId', params: caFirmRoleParams, idParams: caFirmRoleIdParams },
  ]) {
    app.get(
      `${family.prefix}/roles`,
      { config: { requiredPermission: 'roles.view' }, schema: { tags, summary: 'Roles used here, what each allows, and what you may put into a new one', params: family.params, response } },
      controller.catalogue,
    );
    app.post(
      `${family.prefix}/roles`,
      { config: { requiredPermission: 'roles.create', requiredFeature }, schema: { tags, params: family.params, body: createCustomRoleBody, response: { 201: roleCatalogue } } },
      controller.create,
    );
    app.put(
      `${family.prefix}/roles/:roleId`,
      { config: { requiredPermission: 'roles.edit', requiredFeature }, schema: { tags, params: family.idParams, body: updateCustomRoleBody, response } },
      controller.update,
    );
    app.delete(`${family.prefix}/roles/:roleId`, { config: { requiredPermission: 'roles.delete' }, schema: { tags, params: family.idParams, response } }, controller.remove);
  }

  app.get(
    '/partners/:partnerId/client-roles',
    { config: { requiredPermission: 'roles.view' }, schema: { tags, summary: 'Built-in roles and whether this partner offers them to its clients', params: partnerClientRoleParams, response: { 200: partnerClientRoles } } },
    controller.clientRoles,
  );
  app.put(
    '/partners/:partnerId/client-roles',
    { config: { requiredPermission: 'roles.edit' }, schema: { tags, params: partnerClientRoleParams, body: partnerClientRolesBody, response: { 200: partnerClientRoles } } },
    controller.saveClientRoles,
  );
};
