"""Check the packaged R8 metadata and DEX, rather than build flags alone."""
import hashlib,json,sys,zipfile

with zipfile.ZipFile(sys.argv[1]) as bundle:
    metadata_path='BUNDLE-METADATA/com.android.tools/r8.json'
    data=json.loads(bundle.read(metadata_path))
    options=data['options']
    assert all(options[k] for k in ('isObfuscationEnabled','isOptimizationsEnabled','isShrinkingEnabled'))
    assert not options['isDebugModeEnabled'] and not options['isProGuardCompatibilityModeEnabled']
    assert data['resourceOptimization']['isOptimizedShrinkingEnabled']
    scores={name:round(100-data['stats'][key],2) for name,key in (
        ('obfuscation','noObfuscationPercentage'),('optimization','noOptimizationPercentage'),
        ('shrinking','noShrinkingPercentage'))}
    assert min(scores.values())>=25,scores
    dex=[n for n in bundle.infolist() if n.filename.endswith('.dex')]
    assert dex
    checksums={hashlib.sha256(bundle.read(n)).hexdigest() for n in dex}
    assert checksums=={n['checksum'] for n in data['dexFiles']},'R8 metadata does not match the packaged DEX'
    mapping=[n for n in bundle.namelist() if n.endswith('/proguard.map')]
    assert len(mapping)==1 and bundle.getinfo(mapping[0]).file_size>0
    print(json.dumps(dict(r8Version=data['version'],percentages=scores,
        metadataMatchesPackagedDex=True,optimizedResourceShrinking=True,
        mappingEmbedded=True,uncompressedDexBytes=sum(n.file_size for n in dex))))
