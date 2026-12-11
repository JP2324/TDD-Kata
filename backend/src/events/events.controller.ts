import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Role } from '../users/enums/role.enum';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { EventsService } from './events.service';
import { EventResponse } from './schemas/event.schema';

/**
 * Exposes protected event endpoints. Static routes (such as `GET search` in Phase 3)
 * must always be declared before `:id` parameter routes.
 */
@Controller('events')
@UseGuards(JwtAuthGuard, RolesGuard)
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Post()
  @Roles(Role.Admin)
  create(@Body() dto: CreateEventDto): Promise<EventResponse> {
    return this.eventsService.create(dto);
  }

  // Static GET routes (list, search) will be declared here before `:id` in Phase 3.

  @Get(':id')
  findById(@Param('id') id: string): Promise<EventResponse> {
    return this.eventsService.findById(id);
  }

  @Put(':id')
  @Roles(Role.Admin)
  update(@Param('id') id: string, @Body() dto: UpdateEventDto): Promise<EventResponse> {
    return this.eventsService.update(id, dto);
  }

  @Delete(':id')
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string): Promise<void> {
    return this.eventsService.remove(id);
  }
}
