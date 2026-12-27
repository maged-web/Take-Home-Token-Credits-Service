import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { createDataSourceOptions } from './database/data-source.js';

@Module({
  imports: [TypeOrmModule.forRootAsync({ useFactory: () => createDataSourceOptions() })],
})
export class AppModule {}
