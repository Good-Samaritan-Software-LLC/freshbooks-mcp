/**
 * Zod schemas for User entity
 *
 * User account schemas for FreshBooks API
 */

import { z } from 'zod';

/**
 * Business membership schema
 */
export const BusinessMembershipSchema = z.object({
  id: z.number().describe('Business ID'),
  name: z.string().describe('Business name'),
  accountId: z.string().describe('Account ID for this business'),
  role: z.string().describe('User role in this business (e.g., owner, admin, employee)'),
  membershipId: z
    .number()
    .optional()
    .describe(
      "This user's membership ID within this business. Distinct from the business ID, " +
        'and different for every business the user belongs to.',
    ),
});

/**
 * Per-account role.
 *
 * THIS IS WHERE `staffid` COMES FROM. FreshBooks has two separate ID families
 * and they are NOT interchangeable:
 *
 *   - `userId` here is the per-account user id used by the legacy /accounting
 *     endpoints — expenses, invoices — as `staffid`. It is small and scoped to
 *     one account (the account owner is typically 1).
 *   - the top-level `id` on the user is the GLOBAL identity id, used by the
 *     modern /timetracking and /auth endpoints. Passing it as a staffid is
 *     rejected with "Invalid value 'N' for field 'staffid'".
 *
 * To resolve a staffid: find the entry in `roles` whose `accountId` matches the
 * account you are operating on, and use its `userId`.
 */
export const UserRoleSchema = z.object({
  role: z.string().describe('Role in this account (e.g. admin, owner)'),
  userId: z
    .number()
    .describe(
      'Per-account user id. THIS is the value legacy /accounting endpoints expect as staffid.',
    ),
  accountId: z.string().describe('Account this role applies to'),
  systemId: z.number().optional().describe('FreshBooks internal system id for this account'),
});

/**
 * Full User schema with all properties
 */
export const UserSchema = z.object({
  id: z
    .number()
    .describe(
      'Global identity id — used by /timetracking and /auth endpoints. NOT the staffid; see roles[].userId.',
    ),
  email: z.string().email().describe('User email address'),
  firstName: z.string().describe('First name'),
  lastName: z.string().describe('Last name'),
  businessMemberships: z.array(BusinessMembershipSchema).describe('Businesses this user belongs to'),
  roles: z
    .array(UserRoleSchema)
    .optional()
    .describe(
      'Per-account roles. Look up the entry matching your accountId and use its userId as staffid ' +
        'for expense/invoice writes.',
    ),
  phoneNumbers: z.array(z.object({
    title: z.string().optional(),
    number: z.string(),
  })).optional().describe('User phone numbers'),
  addresses: z.array(z.object({
    street: z.string().optional(),
    city: z.string().optional(),
    province: z.string().optional(),
    country: z.string().optional(),
    postalCode: z.string().optional(),
  })).optional().describe('User addresses'),
  profession: z.string().optional().describe('User profession'),
  links: z.object({
    me: z.string().describe('Link to user profile'),
  }).optional().describe('Related resource links'),
});

/**
 * Input schema for getting current user info (no parameters needed)
 */
export const UserMeInputSchema = z.object({
  // No parameters needed - gets current authenticated user
});

/**
 * Output schema for user_me operation
 */
export const UserMeOutputSchema = UserSchema;
