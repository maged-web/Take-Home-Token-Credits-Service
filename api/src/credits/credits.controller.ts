import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import { CreditsService, type ApplyResult } from './credits.service.js';
import { ApplyTokensDto } from './dto/apply-tokens.dto.js';
import { ListTransactionsDto } from './dto/list-transactions.dto.js';
import type { Transaction } from './entities/transaction.entity.js';
import { IdempotencyKey } from './idempotency-key.decorator.js';

type StatusResponse = { status(code: number): unknown };

// What clients see: no user id and no idempotency key.
function toTransactionResponse(transaction: Transaction) {
  const { id, type, amount, balanceAfter, description, createdAt } = transaction;
  return { id, type, amount, balanceAfter, description, createdAt };
}

function respond(res: StatusResponse, { transaction, replayed }: ApplyResult) {
  res.status(replayed ? 200 : 201);
  return toTransactionResponse(transaction);
}

@Controller('users')
export class CreditsController {
  constructor(private readonly credits: CreditsService) {}

  @Get()
  list() {
    return this.credits.listUsers();
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) userId: string) {
    return this.credits.getUser(userId);
  }

  @Get(':id/transactions')
  async transactions(
    @Param('id', ParseUUIDPipe) userId: string,
    @Query() query: ListTransactionsDto,
  ) {
    const { items, nextCursor } = await this.credits.listTransactions(userId, query);
    return { items: items.map(toTransactionResponse), nextCursor };
  }

  @Post(':id/grants')
  async grant(
    @Param('id', ParseUUIDPipe) userId: string,
    @IdempotencyKey() idempotencyKey: string,
    @Body() { amount, description = null }: ApplyTokensDto,
    @Res({ passthrough: true }) res: StatusResponse,
  ) {
    return respond(
      res,
      await this.credits.grant({ userId, amount, description, idempotencyKey }),
    );
  }

  @Post(':id/spends')
  async spend(
    @Param('id', ParseUUIDPipe) userId: string,
    @IdempotencyKey() idempotencyKey: string,
    @Body() { amount, description = null }: ApplyTokensDto,
    @Res({ passthrough: true }) res: StatusResponse,
  ) {
    return respond(
      res,
      await this.credits.spend({ userId, amount, description, idempotencyKey }),
    );
  }
}
