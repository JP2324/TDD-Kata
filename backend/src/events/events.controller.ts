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
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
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
@ApiTags('Events')
@ApiBearerAuth()
@Controller('events')
@UseGuards(JwtAuthGuard, RolesGuard)
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Post()
  @Roles(Role.Admin)
  @ApiOperation({ summary: 'Create a new event (Admin only)' })
  @ApiResponse({ status: 201, description: 'Created event' })
  @ApiResponse({ status: 400, description: 'VALIDATION_ERROR' })
  @ApiResponse({ status: 403, description: 'FORBIDDEN' })
  @ApiResponse({ status: 409, description: 'CONFLICT — duplicate eventCode' })
  create(@Body() dto: CreateEventDto): Promise<EventResponse> {
    return this.eventsService.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List upcoming events sorted by dateTime ascending' })
  @ApiResponse({ status: 200, description: 'Paginated upcoming events { data, meta }' })
  @ApiResponse({ status: 400, description: 'VALIDATION_ERROR' })
  list(@Query() query: PaginationQueryDto): Promise<PaginatedEventsResponse> {
    return this.eventsService.list(query);
  }

  @Get('search')
  @ApiOperation({ summary: 'Search upcoming events with combinable filters and sorting' })
  @ApiResponse({ status: 200, description: 'Paginated matching upcoming events { data, meta }' })
  @ApiResponse({ status: 400, description: 'VALIDATION_ERROR or BAD_REQUEST (range inverted)' })
  search(@Query() query: SearchEventsDto): Promise<PaginatedEventsResponse> {
    return this.eventsService.search(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get event details by ID' })
  @ApiResponse({ status: 200, description: 'Event details' })
  @ApiResponse({ status: 400, description: 'INVALID_ID' })
  @ApiResponse({ status: 404, description: 'NOT_FOUND' })
  findById(@Param('id') id: string): Promise<EventResponse> {
    return this.eventsService.findById(id);
  }

  @Put(':id')
  @Roles(Role.Admin)
  @ApiOperation({ summary: 'Partially update event details (Admin only; excludes seatsAvailable)' })
  @ApiResponse({ status: 200, description: 'Updated event' })
  @ApiResponse({ status: 400, description: 'VALIDATION_ERROR, BAD_REQUEST, or INVALID_ID' })
  @ApiResponse({ status: 403, description: 'FORBIDDEN' })
  @ApiResponse({ status: 404, description: 'NOT_FOUND' })
  @ApiResponse({ status: 409, description: 'CONFLICT — duplicate eventCode' })
  update(@Param('id') id: string, @Body() dto: UpdateEventDto): Promise<EventResponse> {
    return this.eventsService.update(id, dto);
  }

  @Delete(':id')
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an event if it has no confirmed bookings (Admin only)' })
  @ApiResponse({ status: 204, description: 'Event deleted' })
  @ApiResponse({ status: 400, description: 'INVALID_ID' })
  @ApiResponse({ status: 403, description: 'FORBIDDEN' })
  @ApiResponse({ status: 404, description: 'NOT_FOUND' })
  @ApiResponse({ status: 409, description: 'CONFLICT — event has confirmed bookings' })
  remove(@Param('id') id: string): Promise<void> {
    return this.eventsService.remove(id);
  }

  @Post(':id/add-seats')
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Atomically add seats to an event up to capacity cap (Admin only)' })
  @ApiResponse({ status: 200, description: 'Updated event with increased seatsAvailable' })
  @ApiResponse({
    status: 400,
    description: 'VALIDATION_ERROR, INVALID_ID, or capacity cap exceeded',
  })
  @ApiResponse({ status: 403, description: 'FORBIDDEN' })
  @ApiResponse({ status: 404, description: 'NOT_FOUND' })
  addSeats(@Param('id') id: string, @Body() dto: AddSeatsDto): Promise<EventResponse> {
    return this.eventsService.addSeats(id, dto);
  }
}
