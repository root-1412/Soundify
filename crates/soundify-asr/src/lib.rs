//! Soundify speech recognition.
//!
//! Wraps CrispASR's Cohere backend (`cohere_v2`) behind a small serializable
//! API: load a model, transcribe mono audio into timestamped segments, and
//! export the result as SRT or VTT subtitles.

use std::path::Path;

use anyhow::{Result, anyhow};
use serde::Serialize;
use soundify_engine::Audio;

/// Backend name CrispASR uses for the Cohere Transcribe GGUF models.
const BACKEND: &str = "cohere_v2";

/// Options for a single transcription run.
#[derive(Debug, Clone, PartialEq)]
pub struct TranscribeOptions {
    /// Worker threads for the transcription.
    ///
    /// The CrispASR session fixes its thread pool when the model is opened, so
    /// this is advisory: pass the same value that was given to
    /// [`TranscribeModel::load`]. `0` means "no preference".
    pub threads: usize,
    /// Requested language as an ISO 639-1 code (`"ar"` for Arabic).
    ///
    /// `None` or `"auto"` lets the model decide, which is the default mode of
    /// the app.
    pub language: Option<String>,
}

/// One timestamped chunk of recognised speech.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TranscriptSegment {
    /// Start of the segment, in seconds from the start of the audio.
    pub start: f64,
    /// End of the segment, in seconds from the start of the audio.
    pub end: f64,
    /// The recognised text of the segment.
    pub text: String,
}

/// The result of a transcription run.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Transcript {
    /// Language of the transcript.
    ///
    /// The language the model detected, or the requested one when the backend
    /// does not report a detection.
    pub language: String,
    /// The segments, in the order the backend produced them.
    pub segments: Vec<TranscriptSegment>,
    /// All segment text, joined with newlines.
    pub text: String,
}

impl Transcript {
    /// Render the transcript as SubRip (`.srt`) subtitles.
    pub fn to_srt(&self) -> String {
        let mut out = String::new();
        for (index, segment) in self.segments.iter().enumerate() {
            if index > 0 {
                out.push('\n');
            }
            out.push_str(&format!(
                "{}\n{} --> {}\n{}\n",
                index + 1,
                format_timestamp(segment.start, ','),
                format_timestamp(segment.end, ','),
                segment.text,
            ));
        }
        out
    }

    /// Render the transcript as WebVTT (`.vtt`) subtitles.
    pub fn to_vtt(&self) -> String {
        let mut out = String::from("WEBVTT\n\n");
        for segment in &self.segments {
            out.push_str(&format!(
                "{} --> {}\n{}\n\n",
                format_timestamp(segment.start, '.'),
                format_timestamp(segment.end, '.'),
                segment.text,
            ));
        }
        out
    }
}

/// A loaded Cohere model, ready to transcribe.
pub struct TranscribeModel {
    session: crispasr::Session,
    threads: usize,
}

impl TranscribeModel {
    /// Load a Cohere GGUF model from disk.
    ///
    /// `threads` is the worker thread count of the underlying session.
    pub fn load(path: &Path, threads: usize) -> Result<Self> {
        Ok(Self {
            session: open_session(path, threads)?,
            threads,
        })
    }

    /// The worker thread count the model was loaded with.
    pub fn threads(&self) -> usize {
        self.threads
    }

    /// Transcribe mono audio into a [`Transcript`].
    ///
    /// The audio is expected to be 16 kHz mono float PCM; only the first
    /// channel is used, so callers should mix multi-channel input down first.
    pub fn transcribe(&self, audio: &Audio, options: &TranscribeOptions) -> Result<Transcript> {
        let pcm = audio
            .channels
            .first()
            .ok_or_else(|| anyhow!("audio has no channels to transcribe"))?;

        let requested = options
            .language
            .as_deref()
            .map(str::trim)
            .filter(|language| !language.is_empty());
        // "auto" means "let the model decide", which is a missing hint, not a language.
        let hint = requested.filter(|language| !language.eq_ignore_ascii_case("auto"));

        let segments = self
            .session
            .transcribe_with_language(pcm, hint)
            .map_err(|error| anyhow!("transcription failed: {error}"))?;

        let segments: Vec<TranscriptSegment> = segments
            .into_iter()
            .map(|segment| TranscriptSegment {
                start: segment.start,
                end: segment.end,
                text: segment.text.trim().to_string(),
            })
            .collect();
        let text = segments
            .iter()
            .map(|segment| segment.text.as_str())
            .collect::<Vec<_>>()
            .join("\n");

        // The Cohere backend reports "unknown" even for correctly forced
        // Arabic, so fall back to the requested language rather than showing
        // "unknown" in the UI.
        let detected = self.session.detected_language();
        let language = if !detected.trim().is_empty() && !detected.eq_ignore_ascii_case("unknown") {
            detected
        } else {
            requested.unwrap_or("auto").to_string()
        };

        Ok(Transcript {
            language,
            segments,
            text,
        })
    }
}

fn open_session(path: &Path, threads: usize) -> Result<crispasr::Session> {
    let model_path = path
        .to_str()
        .ok_or_else(|| anyhow!("model path is not valid UTF-8: {}", path.display()))?;
    let threads = threads.clamp(1, i32::MAX as usize) as i32;
    crispasr::Session::open_with_backend(model_path, BACKEND, threads).map_err(|error| {
        anyhow!(
            "could not open the transcription model {}: {error}",
            path.display()
        )
    })
}

/// Format seconds as `HH:MM:SS<separator>mmm`.
///
/// `separator` is `,` for SubRip and `.` for WebVTT.
fn format_timestamp(seconds: f64, separator: char) -> String {
    let total_millis = (seconds.max(0.0) * 1000.0).round() as u64;
    let millis = total_millis % 1000;
    let total_seconds = total_millis / 1000;
    let secs = total_seconds % 60;
    let mins = (total_seconds / 60) % 60;
    let hours = total_seconds / 3600;
    format!("{hours:02}:{mins:02}:{secs:02}{separator}{millis:03}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_srt_with_arabic_text() {
        let transcript = Transcript {
            language: "ar".into(),
            segments: vec![TranscriptSegment {
                start: 0.0,
                end: 2.5,
                text: "مرحبا".into(),
            }],
            text: "مرحبا".into(),
        };
        let srt = transcript.to_srt();
        assert!(srt.starts_with("1\n00:00:00,000 --> 00:00:02,500\nمرحبا"));
    }

    #[test]
    fn builds_vtt_timestamp() {
        let transcript = Transcript {
            language: "ar".into(),
            segments: vec![TranscriptSegment {
                start: 1.25,
                end: 3.0,
                text: "اختبار".into(),
            }],
            text: "اختبار".into(),
        };
        assert!(
            transcript
                .to_vtt()
                .contains("00:00:01.250 --> 00:00:03.000")
        );
    }

    #[test]
    fn formats_hours_and_minutes() {
        assert_eq!(format_timestamp(3661.5, ','), "01:01:01,500");
        assert_eq!(format_timestamp(0.0, '.'), "00:00:00.000");
        assert_eq!(format_timestamp(-1.0, ','), "00:00:00,000");
        assert_eq!(format_timestamp(7325.25, '.'), "02:02:05.250");
    }

    #[test]
    fn srt_numbers_segments_and_separates_cues() {
        let transcript = Transcript {
            language: "ar".into(),
            segments: vec![
                TranscriptSegment {
                    start: 0.0,
                    end: 1.0,
                    text: "أولى".into(),
                },
                TranscriptSegment {
                    start: 1.0,
                    end: 2.0,
                    text: "ثانية".into(),
                },
            ],
            text: "أولى\nثانية".into(),
        };
        assert_eq!(
            transcript.to_srt(),
            "1\n00:00:00,000 --> 00:00:01,000\nأولى\n\n2\n00:00:01,000 --> 00:00:02,000\nثانية\n"
        );
    }

    #[test]
    fn model_and_transcript_can_cross_threads() {
        fn assert_send_sync<T: Send + Sync>() {}
        assert_send_sync::<Transcript>();
        assert_send_sync::<TranscriptSegment>();
        // The desktop shell runs the transcription on a blocking worker.
        fn assert_send<T: Send>() {}
        assert_send::<TranscribeModel>();
    }

    #[test]
    fn vtt_starts_with_the_header() {
        let transcript = Transcript {
            language: "ar".into(),
            segments: vec![TranscriptSegment {
                start: 1.25,
                end: 3.0,
                text: "اختبار".into(),
            }],
            text: "اختبار".into(),
        };
        let vtt = transcript.to_vtt();
        assert!(vtt.starts_with("WEBVTT\n\n"));
        assert!(vtt.contains("00:00:01.250 --> 00:00:03.000\nاختبار\n"));
    }
}
