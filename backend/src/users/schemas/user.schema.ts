import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { Role } from '../enums/role.enum';

export type UserDocument = Omit<HydratedDocument<User>, 'id'> & { id: string };

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

@Schema({
  timestamps: true,
  autoIndex: true,
  toJSON: {
    transform: (_doc, ret: Record<string, unknown>) => {
      ret.id = String(ret._id);
      delete ret._id;
      delete ret.__v;
      delete ret.passwordHash;
      return ret;
    },
  },
})
export class User {
  @Prop({ required: true, trim: true, maxlength: 100 })
  name!: string;

  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email!: string;

  @Prop({ required: true })
  passwordHash!: string;

  @Prop({ type: String, enum: Role, default: Role.User })
  role!: Role;
}

export const UserSchema = SchemaFactory.createForClass(User);
