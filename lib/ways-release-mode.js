// Reader and writer flags are deliberately independent. A reader-only
// configuration must not accidentally allow a legacy writer to bypass R2.
export function waysReleaseMode(env=process.env){
 if(env.VERCEL_ENV!=='production')return 'legacy';
 const read=env.WAYS_PUBLICATION_ENABLED==='1',write=env.WAYS_PUBLICATION_WRITES_ENABLED==='1';
 if(read&&!write)return 'invalid';
 if(read&&write)return 'live';
 if(write)return 'shadow';
 return 'legacy';
}
export function waysReaderRequested(env=process.env){const m=waysReleaseMode(env);return m==='live'||m==='invalid'}
export function waysWriterRequested(env=process.env){return waysReleaseMode(env)!=='legacy'}
export function assertWriterMode(env=process.env){if(!['shadow','live'].includes(waysReleaseMode(env)))throw Error('ways_writer_mode_invalid')}
export function assertReaderMode(env=process.env){if(waysReleaseMode(env)!=='live')throw Error('ways_reader_mode_invalid')}
