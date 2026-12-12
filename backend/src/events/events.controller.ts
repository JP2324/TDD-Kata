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
  Query,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Role } from '../users/enums/role.enum';
import { AddSeatsDto } from './dto/add-seats.dto';
import { CreateEventDto } from './dto/create-event.dto';
import { PaginationQueryDto } from './dto/pagination-query.dto';
import { SearchEventsDto } from './dto/search-events.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { EventsService, PaginatedEventsResponse } from './events.service';
import { EventResponse } from './schemas/event.schema';

/**
 * Exposes protected event endpoints. Static routes (`GET ""` and `GET "search"`)
 * are declared before `:id` parameter routes so they are never shadowed.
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

  @Get()
  list(@Query() query: PaginationQueryDto): Promise<PaginatedEventsResponse> {
    return this.eventsService.list(query);
  }

  @Get('search')
  search(@Query() query: SearchEventsDto): Promise<PaginatedEventsResponse> {
    return this.eventsService.search(query);
  }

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

  @Post(':id/add-seats')
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  addSeats(@Param('id') id: string, @Body() dto: AddSeatsDto): Promise<EventResponse> {
    return this.eventsService.addSeats(id, dto);
  }
}
