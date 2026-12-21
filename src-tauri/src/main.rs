#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if notemaker_lib::clip_host() {
        return; // started by the browser extension to save a clip
    }
    notemaker_lib::run()
}
