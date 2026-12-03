import fs from 'node:fs/promises';
import path from 'node:path';
import * as ResEdit from 'resedit';

const stageDir = path.resolve(process.argv[2] || '.local/build/stage');
const srcExe = path.join(stageDir, 'electron.exe');
const dstExe = path.join(stageDir, 'ForTeacherAI.exe');
const icoPath = path.join(stageDir, 'app.ico');

const [exeData, icoData] = await Promise.all([
  fs.readFile(srcExe),
  fs.readFile(icoPath)
]);

const exe = ResEdit.NtExecutable.from(exeData);
const res = ResEdit.NtExecutableResource.from(exe);

// Replace executable icon group with ForTeacherAI icon
const iconFile = ResEdit.Data.IconFile.from(icoData);
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
  res.entries,
  1,
  1033,
  iconFile.icons.map((item) => item.data)
);

// Update Windows Version Info metadata
const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
const vi = viList[0] || ResEdit.Resource.VersionInfo.createEmpty();
vi.setFileVersion(0, 3, 5, 0, 1033);
vi.setProductVersion(0, 3, 5, 0, 1033);
vi.setStringValues(
  { lang: 1033, codepage: 1200 },
  {
    CompanyName: 'ForTeacher AI',
    FileDescription: '포티처AI Windows 데스크톱',
    FileVersion: '0.3.5.0',
    InternalName: 'ForTeacherAI',
    LegalCopyright: 'Copyright (C) ForTeacher AI',
    OriginalFilename: 'ForTeacherAI.exe',
    ProductName: '포티처AI',
    ProductVersion: '0.3.5'
  }
);
vi.outputToResourceEntries(res.entries);

res.outputResource(exe);
const patched = Buffer.from(exe.generate());
await fs.writeFile(dstExe, patched);
await fs.rm(srcExe, { force: true });
await fs.rm(path.join(stageDir, 'resources', 'default_app.asar'), { force: true });
console.log(`Patched Windows executable: ${dstExe} (${patched.length} bytes)`);
