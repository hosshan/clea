use std::fs::File;
use std::io::{Read, Write};
use std::path::Path;
use csv;
use encoding_rs::{Encoding, UTF_8};
use anyhow::{bail, Context, Result};
use crate::csv_engine::reader::CsvData;

pub struct CsvWriter {
    delimiter: u8,
    encoding: &'static Encoding,
    byte_order_mark: bool,
}

const UTF8_BOM: &[u8] = b"\xEF\xBB\xBF";

/// Excel が UTF-8 と判断する目印（BOM）が付いたファイルか
pub fn has_byte_order_mark(path: &Path) -> bool {
    let mut head = [0; 3];
    File::open(path)
        .and_then(|mut file| file.read_exact(&mut head))
        .is_ok()
        && head == UTF8_BOM
}

impl CsvWriter {
    pub fn new() -> Self {
        Self {
            delimiter: b',',
            encoding: UTF_8,
            byte_order_mark: false,
        }
    }

    pub fn with_delimiter(mut self, delimiter: u8) -> Self {
        self.delimiter = delimiter;
        self
    }

    pub fn with_encoding(mut self, encoding: &'static Encoding) -> Self {
        self.encoding = encoding;
        self
    }

    /// UTF-8 で書くときに BOM を付けるか
    pub fn with_byte_order_mark(mut self, enabled: bool) -> Self {
        self.byte_order_mark = enabled;
        self
    }

    pub fn write_file(&self, path: &Path, data: &CsvData) -> Result<()> {
        let mut wtr = csv::WriterBuilder::new()
            .delimiter(self.delimiter)
            .from_writer(vec![]);

        if !data.headers.is_empty() {
            wtr.write_record(&data.headers)
                .context("Failed to write CSV headers")?;
        }

        for row in &data.rows {
            wtr.write_record(row)
                .context("Failed to write CSV row")?;
        }

        let csv_bytes = wtr.into_inner()
            .context("Failed to get CSV bytes")?;

        let encoded_data = if self.encoding == UTF_8 {
            if self.byte_order_mark {
                [UTF8_BOM, &csv_bytes].concat()
            } else {
                csv_bytes
            }
        } else {
            let text = String::from_utf8(csv_bytes)
                .context("Failed to convert CSV to string")?;
            let (encoded, _, has_unmappable) = self.encoding.encode(&text);
            if has_unmappable {
                // そのまま書くと `&#128512;` のような別の文字列に化けるので、書き込まずに知らせる
                let example = data
                    .headers
                    .iter()
                    .chain(data.rows.iter().flatten())
                    .flat_map(|value| value.chars())
                    .find(|c| self.encoding.encode(&c.to_string()).2)
                    .unwrap_or_default();
                bail!(
                    "{} では保存できない文字「{}」が含まれています。「名前を付けて保存」で UTF-8 を選んでください",
                    self.encoding.name(),
                    example
                );
            }
            encoded.to_vec()
        };

        let mut file = File::create(path)
            .context("Failed to create output file")?;
        file.write_all(&encoded_data)
            .context("Failed to write to file")?;

        Ok(())
    }

    #[allow(dead_code)]
    pub fn append_rows(&self, path: &Path, rows: &[Vec<String>]) -> Result<()> {
        let file = std::fs::OpenOptions::new()
            .write(true)
            .append(true)
            .open(path)
            .context("Failed to open file for appending")?;

        let mut wtr = csv::WriterBuilder::new()
            .delimiter(self.delimiter)
            .has_headers(false)
            .from_writer(file);

        for row in rows {
            wtr.write_record(row)
                .context("Failed to append row")?;
        }

        wtr.flush()
            .context("Failed to flush writer")?;

        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::csv_engine::reader::CsvReader;
    use encoding_rs::SHIFT_JIS;

    fn sample(value: &str) -> CsvData {
        CsvReader::new()
            .read_from_string(&format!("氏名,住所\n{value},東京都\n"))
            .unwrap()
    }

    fn temp_file(name: &str) -> std::path::PathBuf {
        std::env::temp_dir().join(format!("clea-writer-{}-{name}.csv", std::process::id()))
    }

    #[test]
    fn writes_shift_jis() {
        let path = temp_file("sjis");
        CsvWriter::new()
            .with_encoding(SHIFT_JIS)
            .write_file(&path, &sample("山田"))
            .unwrap();
        let bytes = std::fs::read(&path).unwrap();
        std::fs::remove_file(&path).unwrap();
        assert_eq!(SHIFT_JIS.decode(&bytes).0, "氏名,住所\n山田,東京都\n");
    }

    #[test]
    fn keeps_the_file_when_a_character_cannot_be_encoded() {
        let path = temp_file("unmappable");
        std::fs::write(&path, "original").unwrap();
        let error = CsvWriter::new()
            .with_encoding(SHIFT_JIS)
            .write_file(&path, &sample("😀"))
            .unwrap_err();
        let content = std::fs::read_to_string(&path).unwrap();
        std::fs::remove_file(&path).unwrap();
        assert!(error.to_string().contains('😀'));
        assert_eq!(content, "original");
    }

    #[test]
    fn keeps_the_byte_order_mark() {
        let path = temp_file("bom");
        CsvWriter::new()
            .with_byte_order_mark(true)
            .write_file(&path, &sample("山田"))
            .unwrap();
        let has_mark = has_byte_order_mark(&path);
        std::fs::remove_file(&path).unwrap();
        assert!(has_mark);
    }
}
