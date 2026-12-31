import { ClassifiedProductDto } from './classified-product.dto';

// What a product is: its folders, its code and, unless typed, its name follow
// from it. A body sending `folderId`, `code` or `components` is a 400 like
// any unknown property (`forbidNonWhitelisted`).
export class RegisterProductDto extends ClassifiedProductDto {}
