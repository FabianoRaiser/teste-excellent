import { IsEmail, IsNotEmpty, IsString, Matches } from 'class-validator';

export class CreateClientDto {
  @IsString()
  @IsNotEmpty()
  legalName!: string;

  @IsString()
  @Matches(/^[A-Za-z0-9./-]{12,20}$/, {
    message: 'cnpj must contain a valid CNPJ (with or without mask)',
  })
  cnpj!: string;

  @IsEmail()
  email!: string;
}
