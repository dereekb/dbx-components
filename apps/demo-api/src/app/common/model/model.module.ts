import { Module } from '@nestjs/common';
import { CalendarModule } from './calendar/calendar.module';
import { EditorTabModule } from './editortab/editortab.module';
import { FormSpaceModule } from './formspace/formspace.module';
import { GuestbookModule } from './guestbook/guestbook.module';
import { NoteTreeModule } from './notetree/notetree.module';
import { ProfileModule } from './profile/profile.module';
import { NotificationModule } from './notification/notification.module';
import { OidcModelModule } from './oidc/oidc.module';
import { StorageFileModule } from './storagefile/storagefile.module';
import { UserExternalConnectionModule } from './userexternalconnection/userexternalconnection.module';

@Module({
  imports: [ProfileModule, NotificationModule, GuestbookModule, StorageFileModule, CalendarModule, FormSpaceModule, NoteTreeModule, EditorTabModule, OidcModelModule, UserExternalConnectionModule],
  exports: [ProfileModule, NotificationModule, GuestbookModule, StorageFileModule, CalendarModule, FormSpaceModule, NoteTreeModule, EditorTabModule, OidcModelModule, UserExternalConnectionModule]
})
export class DemoApiModelModule {}
