import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CreditsModule } from './credits/credits.module.js';
import { createDataSourceOptions } from './database/data-source.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({ useFactory: () => createDataSourceOptions() }),
    CreditsModule,
  ],
})
export class AppModule {}
