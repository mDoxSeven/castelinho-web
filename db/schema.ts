import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text, index, uniqueIndex,primaryKey } from 'drizzle-orm/sqlite-core';

export const configuration = sqliteTable('configuration', {
  key: text('key').primaryKey(), value: text('value').notNull(),
});
export const customers = sqliteTable('customers', {
  id:text('id').primaryKey(),
  authSubject:text('auth_subject').unique(),
  email:text('email').notNull().unique(),
  name:text('name').notNull(), phone:text('phone').notNull(),
  createdAt:text('created_at').notNull(), updatedAt:text('updated_at').notNull(),
});
export const customerRoles=sqliteTable('customer_roles',{
  customerId:text('customer_id').primaryKey().references(()=>customers.id,{onDelete:'cascade'}),
  role:text('role').notNull(),createdAt:text('created_at').notNull(),
});
export const customerAddresses = sqliteTable('customer_addresses', {
  id:text('id').primaryKey(),
  customerId:text('customer_id').notNull().references(()=>customers.id,{onDelete:'cascade'}),
  label:text('label').notNull(),street:text('street').notNull(),number:text('number').notNull(),
  complement:text('complement').notNull(),reference:text('reference').notNull(),
  neighborhood:text('neighborhood').notNull(),city:text('city').notNull(),state:text('state').notNull(),
  postalCode:text('postal_code').notNull(),zoneId:text('zone_id'),
  isDefault:integer('is_default').notNull().default(0),
  createdAt:text('created_at').notNull(),updatedAt:text('updated_at').notNull(),
},table=>[index('customer_addresses_owner').on(table.customerId),uniqueIndex('customer_addresses_one_default').on(table.customerId).where(sql`${table.isDefault}=1`)]);
export const orders = sqliteTable('orders', {
  id: integer('id').primaryKey({autoIncrement: true}),
  publicId: text('public_id').notNull().unique(),
  tokenHash: text('token_hash').notNull(),
  requestKey: text('request_key').notNull().unique(),
  requestHash: text('request_hash').notNull(),
  customerId:text('customer_id').references(()=>customers.id,{onDelete:'set null'}),
  createdAt: text('created_at').notNull(), updatedAt: text('updated_at').notNull(),
  name: text('name').notNull(), phone: text('phone').notNull(), email: text('email').notNull(),
  address: text('address').notNull(), neighborhood: text('neighborhood').notNull(),
  mode: text('mode').notNull(), note: text('note').notNull(),
  guestLocation: text('guest_location'),
  status: text('status').notNull(), paymentMethod: text('payment_method').notNull(),
  paymentStatus: text('payment_status').notNull(), providerId: text('provider_id').unique(),
  paymentData: text('payment_data'), paidAt: text('paid_at'),
  deliveryPaymentConfirmed: integer('delivery_payment_confirmed').notNull().default(0),
  cashTendered: integer('cash_tendered'),
  refundNeeded: integer('refund_needed').notNull().default(0),
  subtotal: integer('subtotal').notNull(), deliveryFee: integer('delivery_fee').notNull(),
  total: integer('total').notNull(), items: text('items').notNull(),
}, table => [index('orders_created').on(table.createdAt), index('orders_status').on(table.status)]);
export const rateLimits = sqliteTable('rate_limits', {
  key: text('key').primaryKey(), window: integer('window').notNull(), count: integer('count').notNull(),
});

// Identidade dos clientes. customer_roles é mantida como dado legado, sem autorizar a equipe.
export const authUser=sqliteTable('customer_auth_user',{
  id:text('id').primaryKey(),name:text('name').notNull(),email:text('email').notNull().unique(),
  emailVerified:integer('email_verified',{mode:'boolean'}).notNull().default(false),image:text('image'),
  createdAt:integer('created_at',{mode:'timestamp_ms'}).notNull(),updatedAt:integer('updated_at',{mode:'timestamp_ms'}).notNull(),
});
export const authSession=sqliteTable('customer_auth_session',{
  id:text('id').primaryKey(),token:text('token').notNull().unique(),
  expiresAt:integer('expires_at',{mode:'timestamp_ms'}).notNull(),
  createdAt:integer('created_at',{mode:'timestamp_ms'}).notNull(),updatedAt:integer('updated_at',{mode:'timestamp_ms'}).notNull(),
  ipAddress:text('ip_address'),userAgent:text('user_agent'),
  userId:text('user_id').notNull().references(()=>authUser.id,{onDelete:'cascade'}),
},table=>[index('customer_auth_session_user').on(table.userId)]);
export const authAccount=sqliteTable('customer_auth_account',{
  id:text('id').primaryKey(),accountId:text('account_id').notNull(),providerId:text('provider_id').notNull(),
  userId:text('user_id').notNull().references(()=>authUser.id,{onDelete:'cascade'}),
  accessToken:text('access_token'),refreshToken:text('refresh_token'),idToken:text('id_token'),
  accessTokenExpiresAt:integer('access_token_expires_at',{mode:'timestamp_ms'}),refreshTokenExpiresAt:integer('refresh_token_expires_at',{mode:'timestamp_ms'}),
  scope:text('scope'),password:text('password'),
  createdAt:integer('created_at',{mode:'timestamp_ms'}).notNull(),updatedAt:integer('updated_at',{mode:'timestamp_ms'}).notNull(),
},table=>[index('customer_auth_account_user').on(table.userId),uniqueIndex('customer_auth_account_provider').on(table.providerId,table.accountId)]);
export const authVerification=sqliteTable('customer_auth_verification',{
  id:text('id').primaryKey(),identifier:text('identifier').notNull(),value:text('value').notNull(),
  expiresAt:integer('expires_at',{mode:'timestamp_ms'}).notNull(),
  createdAt:integer('created_at',{mode:'timestamp_ms'}).notNull(),updatedAt:integer('updated_at',{mode:'timestamp_ms'}).notNull(),
},table=>[index('customer_auth_verification_identifier').on(table.identifier)]);

// Identidade da equipe independente das contas de clientes.
export const staffAuthUser=sqliteTable('staff_auth_user',{
  id:text('id').primaryKey(),name:text('name').notNull(),email:text('email').notNull().unique(),
  emailVerified:integer('email_verified',{mode:'boolean'}).notNull().default(false),image:text('image'),
  createdAt:integer('created_at',{mode:'timestamp_ms'}).notNull(),updatedAt:integer('updated_at',{mode:'timestamp_ms'}).notNull(),
});
export const staffAuthSession=sqliteTable('staff_auth_session',{
  id:text('id').primaryKey(),token:text('token').notNull().unique(),
  expiresAt:integer('expires_at',{mode:'timestamp_ms'}).notNull(),
  createdAt:integer('created_at',{mode:'timestamp_ms'}).notNull(),updatedAt:integer('updated_at',{mode:'timestamp_ms'}).notNull(),
  ipAddress:text('ip_address'),userAgent:text('user_agent'),
  userId:text('user_id').notNull().references(()=>staffAuthUser.id,{onDelete:'cascade'}),
},table=>[index('staff_auth_session_user').on(table.userId)]);
export const staffAuthAccount=sqliteTable('staff_auth_account',{
  id:text('id').primaryKey(),accountId:text('account_id').notNull(),providerId:text('provider_id').notNull(),
  userId:text('user_id').notNull().references(()=>staffAuthUser.id,{onDelete:'cascade'}),
  accessToken:text('access_token'),refreshToken:text('refresh_token'),idToken:text('id_token'),
  accessTokenExpiresAt:integer('access_token_expires_at',{mode:'timestamp_ms'}),refreshTokenExpiresAt:integer('refresh_token_expires_at',{mode:'timestamp_ms'}),
  scope:text('scope'),password:text('password'),
  createdAt:integer('created_at',{mode:'timestamp_ms'}).notNull(),updatedAt:integer('updated_at',{mode:'timestamp_ms'}).notNull(),
},table=>[index('staff_auth_account_user').on(table.userId),uniqueIndex('staff_auth_account_provider').on(table.providerId,table.accountId)]);
export const staffAuthVerification=sqliteTable('staff_auth_verification',{
  id:text('id').primaryKey(),identifier:text('identifier').notNull(),value:text('value').notNull(),
  expiresAt:integer('expires_at',{mode:'timestamp_ms'}).notNull(),
  createdAt:integer('created_at',{mode:'timestamp_ms'}).notNull(),updatedAt:integer('updated_at',{mode:'timestamp_ms'}).notNull(),
},table=>[index('staff_auth_verification_identifier').on(table.identifier)]);

export const staffMembers=sqliteTable('staff_members',{
  userId:text('user_id').primaryKey().references(()=>staffAuthUser.id,{onDelete:'cascade'}),
  role:text('role').notNull(),active:integer('active').notNull().default(1),permissions:text('permissions'),
  createdAt:text('created_at').notNull(),updatedAt:text('updated_at').notNull(),
});

export const printJobs=sqliteTable('print_jobs',{
  id:text('id').primaryKey(),orderId:integer('order_id').references(()=>orders.id,{onDelete:'set null'}),kind:text('kind').notNull(),
  automaticKey:text('automatic_key').unique(),printer:text('printer').notNull(),width:integer('width').notNull(),
  status:text('status').notNull().default('pending'),error:text('error').notNull().default(''),createdAt:text('created_at').notNull(),updatedAt:text('updated_at').notNull(),
},table=>[index('print_jobs_queue').on(table.status,table.createdAt)]);

export const orderMessages=sqliteTable('order_messages',{
  id:integer('id').primaryKey({autoIncrement:true}),
  orderId:integer('order_id').notNull().references(()=>orders.id,{onDelete:'cascade'}),
  authorType:text('author_type').notNull(),authorId:text('author_id').notNull(),
  authorName:text('author_name').notNull(),authorRole:text('author_role'),
  body:text('body').notNull(),clientKey:text('client_key').notNull(),createdAt:text('created_at').notNull(),
},table=>[index('order_messages_timeline').on(table.orderId,table.id),uniqueIndex('order_messages_retry').on(table.orderId,table.authorType,table.authorId,table.clientKey)]);
export const orderChatReads=sqliteTable('order_chat_reads',{
  orderId:integer('order_id').notNull().references(()=>orders.id,{onDelete:'cascade'}),
  readerType:text('reader_type').notNull(),readerId:text('reader_id').notNull(),
  lastReadId:integer('last_read_id').notNull().default(0),updatedAt:text('updated_at').notNull(),
},table=>[primaryKey({columns:[table.orderId,table.readerType,table.readerId]})]);
