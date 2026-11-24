import {sqliteTable,text,integer,uniqueIndex,index} from 'drizzle-orm/sqlite-core';
export const profiles=sqliteTable('profiles',{
  id:text('id').primaryKey(),code:text('code').notNull(),nickname:text('nickname').notNull(),createdAt:integer('created_at').notNull()
},t=>[uniqueIndex('profiles_code_unique').on(t.code)]);
export const friendships=sqliteTable('friendships',{
  id:text('id').primaryKey(),fromId:text('from_id').notNull().references(()=>profiles.id),toId:text('to_id').notNull().references(()=>profiles.id),pairKey:text('pair_key').notNull(),status:text('status').notNull().default('pending'),createdAt:integer('created_at').notNull(),updatedAt:integer('updated_at').notNull()
},t=>[uniqueIndex('friendships_pair_unique').on(t.pairKey),index('friendships_from_idx').on(t.fromId),index('friendships_to_idx').on(t.toId)]);
export const requestLimits=sqliteTable('request_limits',{
  key:text('key').primaryKey(),attempts:integer('attempts').notNull(),expiresAt:integer('expires_at').notNull()
});
