use std::process::{Command, exit};

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let status = Command::new("rust-lld.exe")
        .arg("-flavor")
        .arg("gnu")
        .args(&args)
        .status()
        .expect("failed to execute rust-lld.exe");
    exit(status.code().unwrap_or(1));
}
