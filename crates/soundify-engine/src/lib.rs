//! Soundify audio engine.
//!
//! - [`stft`] implements the Bandit-compatible STFT/iSTFT.
//! - [`wav`] reads and writes WAV files.
//! - [`bandit`] runs Bandit v2 through ONNX Runtime.
//! - [`pipeline`] chunked end-to-end separation.

pub mod bandit;
pub mod pipeline;
pub mod stft;
pub mod wav;

pub use bandit::BanditModel;
pub use pipeline::{separate_file, SeparationOptions, SeparationResult, SAMPLE_RATE};
pub use stft::{fade_window, Spectrum, Stft};
pub use wav::{read_wav, write_f32, write_pcm16, Audio};
