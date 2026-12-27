package com.sautilink.nativeapp.feature.verification

import android.Manifest
import android.content.pm.PackageManager
import android.net.Uri
import android.widget.VideoView
import android.os.SystemClock
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.*
import androidx.camera.view.PreviewView
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.Job
import java.io.File

internal const val VERIFICATION_SELFIE_MAX_DURATION_MS = 5_000L
internal const val VERIFICATION_SELFIE_TARGET_BITRATE = 2_000_000

@Composable
internal fun VerificationSelfieCamera(onClose: () -> Unit, onUpload: suspend (File, (Float) -> Unit) -> Unit) {
    val context = LocalContext.current
    val owner = LocalLifecycleOwner.current
    val executor = remember(context) { ContextCompat.getMainExecutor(context) }
    val scope = rememberCoroutineScope()
    var allowed by remember { mutableStateOf(ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) }
    var error by remember { mutableStateOf<String?>(null) }
    val permissions = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
        allowed = result[Manifest.permission.CAMERA] == true
        if (!allowed) error = "Allow camera access to record a video selfie."
    }
    var provider by remember { mutableStateOf<ProcessCameraProvider?>(null) }
    val previewView = remember { PreviewView(context).apply { implementationMode = PreviewView.ImplementationMode.COMPATIBLE } }
    val preview = remember { Preview.Builder().build().apply { setSurfaceProvider(previewView.surfaceProvider) } }
    val capture = remember { VideoCapture.withOutput(Recorder.Builder().setTargetVideoEncodingBitRate(VERIFICATION_SELFIE_TARGET_BITRATE).setQualitySelector(QualitySelector.from(Quality.HD, FallbackStrategy.lowerQualityOrHigherThan(Quality.HD))).build()) }
    var cameraReady by remember { mutableStateOf(false) }
    var recording by remember { mutableStateOf<Recording?>(null) }
    var recorded by remember { mutableStateOf(false) }
    var file by remember { mutableStateOf<File?>(null) }
    var uploaded by remember { mutableStateOf(false) }
    var uploading by remember { mutableStateOf(false) }
    var uploadJob by remember { mutableStateOf<Job?>(null) }
    var elapsed by remember { mutableLongStateOf(0) }
    var startedAt by remember { mutableLongStateOf(0) }
    val borderProgress = rememberVerificationRecordingProgress(startedAt, recorded)
    var uploadProgress by remember { mutableFloatStateOf(0f) }
    var cameraRevision by remember { mutableIntStateOf(0) }
    val active = remember { java.util.concurrent.atomic.AtomicBoolean(true) }
    LaunchedEffect(allowed, cameraRevision) {
        if (!allowed) return@LaunchedEffect
        val future = ProcessCameraProvider.getInstance(context)
        future.addListener({
            if (!active.get()) return@addListener
            try {
                val camera = future.get()
                if (!camera.hasCamera(CameraSelector.DEFAULT_FRONT_CAMERA)) {
                    error = "A front camera is needed to record a video selfie."
                } else {
                    provider = camera
                    camera.bindToLifecycle(owner, CameraSelector.DEFAULT_FRONT_CAMERA, preview, capture)
                    cameraReady = true
                }
            } catch (_: Exception) { error = "The camera could not be opened. Please try again." }
        }, executor)
    }
    LaunchedEffect(Unit) { if (!allowed) permissions.launch(arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO)) }
    DisposableEffect(Unit) {
        onDispose {
            active.set(false)
            recording?.close()
            provider?.unbind(preview, capture)
            if (!uploaded) { file?.delete(); file?.let { File(it.path + ".upload").delete() } }
        }
    }
    Dialog(onDismissRequest = { if (!uploading && recording == null) onClose() }) {
        Surface(shape = RoundedCornerShape(24.dp), color = MaterialTheme.colorScheme.surface) {
            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Video Selfie", style = MaterialTheme.typography.titleLarge)
                Text(if (recording != null) "Recording · ${(elapsed / 1_000).coerceAtMost(5)} / 5 seconds" else "Recording stops automatically at 5 seconds.", style = MaterialTheme.typography.bodySmall)
                Box(Modifier.fillMaxWidth().aspectRatio(3f / 4f).clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.surfaceContainer)) {
                    if (recorded && file != null) {
                        AndroidView(factory = { VideoView(it).apply {
                            setVideoURI(Uri.fromFile(file))
                            setOnPreparedListener { player -> player.isLooping = true; start() }
                        } }, onRelease = { it.stopPlayback() }, modifier = Modifier.fillMaxSize().padding(4.dp).clip(RoundedCornerShape(12.dp)))
                    } else if (allowed) AndroidView(factory = { previewView }, modifier = Modifier.fillMaxSize().padding(4.dp).clip(RoundedCornerShape(12.dp)))
                    if (recording != null || recorded) VerificationRecordingFrame({ borderProgress.value }, Modifier.matchParentSize())
                }
                error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
                if (recorded) {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        OutlinedButton(onClick = { file?.delete(); file?.let { File(it.path + ".upload").delete() }; file = null; recorded = false; elapsed = 0; startedAt = 0; error = null; cameraRevision++ }, enabled = !uploading, modifier = Modifier.weight(1f)) { Text("Retry") }
                        Button(onClick = {
                            val video = file ?: return@Button
                            uploading = true; error = null; uploadProgress = 0f
                            uploadJob = scope.launch {
                                try { onUpload(video) { progress -> scope.launch { uploadProgress = progress } }; uploaded = true }
                                catch (cancelled: CancellationException) { throw cancelled }
                                catch (failure: Exception) { error = failure.message ?: "Could not upload your video selfie. Try again." }
                                finally { uploading = false; uploadJob = null }
                            }
                        }, enabled = !uploading, modifier = Modifier.weight(1f)) { Text(if (uploading) "${(uploadProgress * 100).toInt()}%" else "Upload") }
                    }
                    if (uploading) {
                        LinearProgressIndicator(progress = { uploadProgress }, modifier = Modifier.fillMaxWidth())
                        Text(if (uploadProgress >= .99f) "Finishing upload…" else "Uploading your video selfie…", style = MaterialTheme.typography.bodySmall)
                    }
                } else if (allowed) {
                    Button(onClick = {
                        val output = newVerificationSelfie(context)
                        file = output; error = null; elapsed = 0
                        val options = FileOutputOptions.Builder(output).setDurationLimitMillis(VERIFICATION_SELFIE_MAX_DURATION_MS).setFileSizeLimit(VERIFICATION_SELFIE_MAX_BYTES).build()
                        try {
                            var pending = capture.output.prepareRecording(context, options)
                            if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) pending = pending.withAudioEnabled()
                            recording = pending.start(executor) { event ->
                                elapsed = event.recordingStats.recordedDurationNanos / 1_000_000
                                if (event is VideoRecordEvent.Start) startedAt = SystemClock.elapsedRealtime()
                                if (event is VideoRecordEvent.Finalize) {
                                    recording = null
                                    startedAt = 0
                                    provider?.unbind(preview, capture)
                                    cameraReady = false
                                    if ((!event.hasError() || event.error == VideoRecordEvent.Finalize.ERROR_DURATION_LIMIT_REACHED) && output.length() > 0) recorded = true
                                    else { output.delete(); file = null; error = "Recording could not finish. Please try again."; cameraRevision++ }
                                }
                            }
                        } catch (_: Exception) { output.delete(); file = null; recording = null; error = "Recording could not start. Please try again." }
                    }, enabled = cameraReady && recording == null, modifier = Modifier.fillMaxWidth()) { Text(if (recording != null) "Recording…" else "Record") }
                } else TextButton(onClick = { permissions.launch(arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO)) }) { Text("Allow camera") }
                TextButton(onClick = { if (uploading) uploadJob?.cancel() else onClose() }, enabled = recording == null) {
                    Text(if (uploading) "Pause upload" else "Cancel")
                }
            }
        }
    }
}
